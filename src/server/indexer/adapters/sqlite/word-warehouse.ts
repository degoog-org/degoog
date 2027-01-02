import { Database } from "bun:sqlite";
import { statSync } from "fs";
import { eachEntry, readBlock, type PackedWord } from "../../words/codec";
import type { PageText } from "../../words/page-words";
import {
  RETIRED_GRACE_MS,
  type MergeSource,
  type SegmentSink,
  type Publication,
  type WordState,
  type WordWarehouse,
} from "../../words/types";
import type { DictionaryShelf, MaybePacked } from "../../pages/shelf";
import { sqliteShelf } from "./page-store";
import { SEGMENT_TABLES_DDL } from "./word-schema";
import { lockFile, removeSegmentFile, segmentFile, segmentIdsOnDisk } from "./word-files";

const ROWS_PER_COMMIT = 500;
const FRESH_ROWS_PER_READ = 5_000;
const FRESH_ROWS_PER_DELETE = 5_000;
const BLOCK_BYTES = 3_900;
const BUSY_TIMEOUT_MS = 10_000;

interface FreshRow {
  word: string;
  score: number;
  page: number;
  generation: number;
}

class FreshSource implements MergeSource {
  word = Buffer.alloc(0);
  docs = 0;
  private _rows: FreshRow[] = [];
  private _at = 0;
  private _group: FreshRow[] = [];
  private _ended = false;

  constructor(
    private readonly _db: Database,
    private readonly _generation: number,
  ) {}

  private _peek(): FreshRow | null {
    if (this._at < this._rows.length) return this._rows[this._at];
    if (this._ended) return null;
    const last = this._rows[this._rows.length - 1];
    this._rows = (
      last
        ? this._db
            .query(
              `SELECT word, score, page, generation FROM word_fresh
               WHERE word >= ?1 AND (word > ?1 OR score < ?2 OR (score = ?2 AND (page > ?3 OR (page = ?3 AND generation > ?4))))
               ORDER BY word, score DESC, page, generation LIMIT ?5`,
            )
            .all(last.word, last.score, last.page, last.generation, FRESH_ROWS_PER_READ)
        : this._db
            .query(
              `SELECT word, score, page, generation FROM word_fresh
               ORDER BY word, score DESC, page, generation LIMIT ?`,
            )
            .all(FRESH_ROWS_PER_READ)
    ) as FreshRow[];
    this._at = 0;
    this._ended = this._rows.length === 0;
    return this._rows[0] ?? null;
  }

  advance(): boolean {
    this._group = [];
    for (;;) {
      const row = this._peek();
      if (!row || (this._group.length > 0 && row.word !== this._group[0].word)) break;
      this._at++;
      if (row.generation <= this._generation) this._group.push(row);
    }
    if (this._group.length === 0) return false;
    this.word = Buffer.from(this._group[0].word);
    this.docs = this._group.length;
    return true;
  }

  entries(visit: (page: number, score: number) => void): void {
    for (const row of this._group) visit(row.page, row.score);
  }

  close(): void {}
}

class SegmentFileSource implements MergeSource {
  word = Buffer.alloc(0);
  docs = 0;
  private readonly _db: Database;
  private _list: Uint8Array = new Uint8Array(0);
  private _block: PackedWord[] = [];
  private _lastBlock: string | null = null;
  private _own: PackedWord | null = null;
  private _lastOwn: string | null = null;
  private _closed = false;

  constructor(file: string) {
    this._db = new Database(file, { readonly: true });
  }

  private _fill(): void {
    if (!this._own) {
      this._own = (
        this._lastOwn === null
          ? this._db.query("SELECT word, docs, list FROM own ORDER BY word LIMIT 1").get()
          : this._db.query("SELECT word, docs, list FROM own WHERE word > ? ORDER BY word LIMIT 1").get(this._lastOwn)
      ) as PackedWord | null;
    }
    if (this._block.length > 0) return;
    const next = (
      this._lastBlock === null
        ? this._db.query("SELECT first, data FROM block ORDER BY first LIMIT 1").get()
        : this._db.query("SELECT first, data FROM block WHERE first > ? ORDER BY first LIMIT 1").get(this._lastBlock)
    ) as { first: string; data: Uint8Array } | null;
    if (!next) return;
    this._lastBlock = next.first;
    this._block = readBlock(next.data);
  }

  advance(): boolean {
    this._fill();
    const inBlock = this._block[0];
    if (!inBlock && !this._own) return false;
    const takeOwn =
      this._own !== null &&
      (!inBlock || Buffer.compare(Buffer.from(this._own.word), Buffer.from(inBlock.word)) < 0);
    const next = takeOwn ? this._own! : this._block.shift()!;
    if (takeOwn) {
      this._lastOwn = next.word;
      this._own = null;
    }
    this.word = Buffer.from(next.word);
    this.docs = next.docs;
    this._list = next.list;
    return true;
  }

  entries(visit: (page: number, score: number) => void): void {
    eachEntry(this._list, Infinity, visit);
  }

  close(): void {
    if (this._closed) return;
    this._closed = true;
    this._db.close();
  }
}

export class SqliteWarehouse implements WordWarehouse {
  readonly blockBytes = BLOCK_BYTES;
  protected readonly _db: Database;
  private readonly _shelf: DictionaryShelf;
  private readonly _inode: number | undefined;
  private _lock: Database | null = null;

  constructor(protected readonly _indexFile: string) {
    this._db = new Database(_indexFile, { create: false, readwrite: true });
    this._db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
    this._db.exec("PRAGMA wal_autocheckpoint = 0");
    this._shelf = sqliteShelf(this._db);
    this._inode = this._inodeNow();
  }

  private _inodeNow(): number | undefined {
    return statSync(this._indexFile, { throwIfNoEntry: false })?.ino;
  }

  private get _cleared(): boolean {
    return this._inodeNow() !== this._inode;
  }

  async acquire(): Promise<boolean> {
    const lock = new Database(lockFile(this._indexFile), { create: true });
    try {
      lock.exec("BEGIN EXCLUSIVE");
    } catch (err) {
      lock.close();
      if ((err as { code?: string }).code !== "SQLITE_BUSY") throw err;
      return false;
    }
    this._lock = lock;
    return true;
  }

  async release(): Promise<void> {
    this._lock?.close();
    this._lock = null;
  }

  async close(): Promise<void> {
    await this.release();
    this._db.close();
  }

  async state(): Promise<WordState> {
    const row = this._db
      .query("SELECT ready, build_asked, typical_length FROM word_state WHERE id = 1")
      .get() as { ready: number; build_asked: number; typical_length: number };
    const fresh = this._db
      .query("SELECT COUNT(*) AS pages, MAX(page) AS last FROM word_fresh WHERE word = ''")
      .get() as { pages: number; last: number | null };
    const segments = this._db
      .query("SELECT id, pages, max_page FROM word_segments WHERE retired_at IS NULL")
      .all() as { id: number; pages: number; max_page: number }[];
    return {
      ready: row.ready === 1,
      buildAsked: row.build_asked,
      typicalLength: row.typical_length,
      freshPages: fresh.pages,
      maxPage: Math.max(fresh.last ?? 0, ...segments.map((s) => s.max_page)),
      segments,
    };
  }

  async sweep(): Promise<void> {
    this._db
      .query("DELETE FROM word_segments WHERE retired_at IS NOT NULL AND retired_at < ?")
      .run(Date.now() - RETIRED_GRACE_MS);
    const known = new Set(
      (this._db.query("SELECT id FROM word_segments").all() as { id: number }[]).map((r) => r.id),
    );
    for (const id of segmentIdsOnDisk(this._indexFile)) {
      if (!known.has(id)) removeSegmentFile(this._indexFile, id);
    }
  }

  async nextGeneration(): Promise<number> {
    const row = this._db
      .query(
        "UPDATE word_state SET generation = generation + 1 WHERE id = 1 RETURNING generation",
      )
      .get() as { generation: number };
    return row.generation - 1;
  }

  async pagesAfter(id: number, limit: number): Promise<PageText[]> {
    return this._shelf.openNow(
      this._db
        .query(
          `SELECT * FROM (SELECT id, title, snippet, url, NULL AS packed FROM urls WHERE id > ?1 ORDER BY id LIMIT ?2)
           UNION ALL
           SELECT * FROM (SELECT id, '', '', '', data FROM pages WHERE id > ?1 ORDER BY id LIMIT ?2)
           ORDER BY id LIMIT ?2`,
        )
        .all(id, limit) as (PageText & MaybePacked)[],
      true,
    );
  }

  async sink(id: number): Promise<SegmentSink> {
    const db = new Database(segmentFile(this._indexFile, id), { create: true });
    db.exec("PRAGMA journal_mode = DELETE; PRAGMA synchronous = NORMAL");
    for (const ddl of SEGMENT_TABLES_DDL) db.exec(ddl);
    const own = db.prepare("INSERT INTO own (word, docs, list) VALUES (?, ?, ?)");
    const block = db.prepare("INSERT INTO block (first, data) VALUES (?, ?)");
    let open = 0;
    const step = (): void => {
      if (++open < ROWS_PER_COMMIT) return;
      db.exec("COMMIT; BEGIN");
      open = 0;
    };
    db.exec("BEGIN");
    return {
      own: (word, docs, list) => {
        own.run(word, docs, list);
        step();
      },
      block: (first, data) => {
        block.run(first, data);
        step();
      },
      close: async () => {
        db.exec("COMMIT");
        db.close();
      },
    };
  }

  async freshSource(generation: number): Promise<MergeSource> {
    return new FreshSource(this._db, generation);
  }

  async segmentSources(id: number): Promise<MergeSource[]> {
    return [new SegmentFileSource(segmentFile(this._indexFile, id))];
  }

  async publish({ segment, retired, generation, buildAnswered }: Publication): Promise<void> {
    if (this._cleared) {
      throw new Error("the index was cleared while its word lists were being built");
    }
    this._db.transaction(() => {
      const retire = this._db.query("UPDATE word_segments SET retired_at = ? WHERE id = ?");
      for (const id of retired) retire.run(Date.now(), id);
      if (segment) {
        this._db
          .query("INSERT INTO word_segments (id, pages, max_page, common) VALUES (?, ?, ?, ?)")
          .run(segment.id, segment.pages, segment.maxPage, JSON.stringify(segment.common));
      }
      this._db
        .query(
          `UPDATE word_state SET ready = ready OR build_asked = ?2, typical_length = COALESCE(?1, typical_length),
             build_asked = CASE WHEN build_asked = ?2 THEN 0 ELSE build_asked END
           WHERE id = 1`,
        )
        .run(segment?.typicalLength ?? null, buildAnswered ?? -1);
    }).immediate();
    const drop = this._db.query(
      `DELETE FROM word_fresh WHERE (word, score, page, generation) IN (
         SELECT word, score, page, generation FROM word_fresh WHERE generation <= ? LIMIT ?
       )`,
    );
    while (drop.run(generation, FRESH_ROWS_PER_DELETE).changes > 0) await Bun.sleep(1);
  }

  async discard(id: number): Promise<void> {
    if (!this._cleared && this._db.query("SELECT 1 FROM word_segments WHERE id = ?").get(id)) return;
    removeSegmentFile(this._indexFile, id);
  }
}
