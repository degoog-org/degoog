import postgres, { type TransactionSql } from "postgres";
import { logger } from "../../../utils/logger";
import type { PgConnectionInput } from "../../db/pg-pool";
import type { DictionaryShelf, MaybePacked } from "../../pages/shelf";
import { pgShelf } from "./page-schema";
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
import type { PgSql } from "./statements";
import { lockName, workerName } from "./word-lock";
import { blockTable, ownTable } from "./word-schema";

const BLOCK_BYTES = 1_900;
const ROWS_PER_READ = 5_000;
const BLOCKS_PER_READ = 500;
const LISTS_PER_READ = 50;
const FRESH_ROWS_PER_DELETE = 5_000;
const COPY_CHUNK = 256_000;
const CONNECTIONS = 4;
const COPY_CHECK_MS = 5_000;
const COPY_LOST_CHECKS = 2;
const LOCK_TIMEOUT = "5s";
const RELEASE_WITHIN_MS = 5_000;

abstract class BatchedSource<Row> implements MergeSource {
  word: Buffer = Buffer.alloc(0);
  docs = 0;
  protected rows: Row[] = [];
  protected at = 0;
  protected ended = false;

  protected abstract load(): Promise<Row[]>;
  protected abstract take(): boolean;
  abstract entries(visit: (page: number, score: number) => void): void;

  protected async refill(): Promise<void> {
    const next = await this.load();
    this.ended = next.length === 0;
    this.rows = [...this.rows.slice(this.at), ...next];
    this.at = 0;
  }

  advance(): boolean | Promise<boolean> {
    return this.take() || (this.ended ? false : this.refill().then(() => this.advance()));
  }

  close(): void {}
}

interface FreshRow {
  word: string;
  score: number;
  page: string;
  generation: string;
}

class PgFreshSource extends BatchedSource<FreshRow> {
  private _group: FreshRow[] = [];
  private _last: FreshRow | null = null;

  constructor(
    private readonly _sql: PgSql,
    private readonly _schema: string,
    private readonly _generation: number,
  ) {
    super();
  }

  protected async load(): Promise<FreshRow[]> {
    const sql = this._sql;
    const last = this._last;
    const rows = await sql<FreshRow[]>`
      SELECT word, score, page, generation FROM ${sql(this._schema)}.word_fresh
      WHERE generation <= ${this._generation}
        ${last
          ? sql`AND word >= ${last.word} COLLATE "C" AND (
              word > ${last.word} COLLATE "C"
              OR score < ${last.score}
              OR (score = ${last.score} AND (page, generation) > (${last.page}, ${last.generation}))
            )`
          : sql``}
      ORDER BY word, score DESC, page, generation LIMIT ${ROWS_PER_READ}
    `;
    if (rows.length) this._last = rows[rows.length - 1];
    return [...rows];
  }

  protected take(): boolean {
    const first = this.rows[this.at];
    if (!first) return false;
    let end = this.at + 1;
    while (end < this.rows.length && this.rows[end].word === first.word) end++;
    if (end === this.rows.length && !this.ended) return false;
    this._group = this.rows.slice(this.at, end);
    this.at = end;
    this.word = Buffer.from(first.word);
    this.docs = this._group.length;
    return true;
  }

  entries(visit: (page: number, score: number) => void): void {
    for (const row of this._group) visit(Number(row.page), Number(row.score));
  }
}

abstract class ListSource extends BatchedSource<PackedWord> {
  private _list: Uint8Array = new Uint8Array(0);

  protected take(): boolean {
    const next = this.rows[this.at];
    if (!next) return false;
    this.at++;
    this.word = Buffer.from(next.word);
    this.docs = Number(next.docs);
    this._list = next.list;
    return true;
  }

  entries(visit: (page: number, score: number) => void): void {
    eachEntry(this._list, Infinity, visit);
  }
}

class PgBlockSource extends ListSource {
  private _last: string | null = null;

  constructor(
    private readonly _sql: PgSql,
    private readonly _schema: string,
    private readonly _id: number,
  ) {
    super();
  }

  protected async load(): Promise<PackedWord[]> {
    const sql = this._sql;
    const rows = await sql<{ first: string; data: Uint8Array }[]>`
      SELECT first, data FROM ${sql(this._schema)}.${sql(blockTable(this._id))}
      ${this._last === null ? sql`` : sql`WHERE first > ${this._last} COLLATE "C"`}
      ORDER BY first LIMIT ${BLOCKS_PER_READ}
    `;
    if (rows.length) this._last = rows[rows.length - 1].first;
    return rows.flatMap((r) => readBlock(r.data));
  }
}

class PgOwnSource extends ListSource {
  private _last: string | null = null;

  constructor(
    private readonly _sql: PgSql,
    private readonly _schema: string,
    private readonly _id: number,
  ) {
    super();
  }

  protected async load(): Promise<PackedWord[]> {
    const sql = this._sql;
    const rows = await sql<PackedWord[]>`
      SELECT word, docs, list FROM ${sql(this._schema)}.${sql(ownTable(this._id))}
      ${this._last === null ? sql`` : sql`WHERE word > ${this._last} COLLATE "C"`}
      ORDER BY word LIMIT ${LISTS_PER_READ}
    `;
    if (rows.length) this._last = rows[rows.length - 1].word;
    return [...rows];
  }
}

const _escape = (text: string): string =>
  text.replace(/\\/g, "\\\\").replace(/\t/g, "\\t").replace(/\n/g, "\\n").replace(/\r/g, "\\r");

const _hex = (bytes: Uint8Array): string => `\\\\x${Buffer.from(bytes).toString("hex")}`;

export class PgWarehouse implements WordWarehouse {
  readonly blockBytes = BLOCK_BYTES;
  protected readonly _sql: PgSql;
  private readonly _shelf: DictionaryShelf;
  private _born = "";
  private _lock: postgres.ReservedSql | null = null;
  private _lockPid = 0;

  constructor(
    connection: PgConnectionInput,
    protected readonly _schema: string,
  ) {
    const options = {
      max: CONNECTIONS,
      connect_timeout: 10,
      prepare: false,
      onnotice: () => {},
      connection: { application_name: workerName(_schema) },
    };
    this._sql =
      typeof connection === "string" ? postgres(connection, options) : postgres({ ...connection, ...options });
    this._shelf = pgShelf(this._sql, _schema);
  }

  async acquire(): Promise<boolean> {
    const lock = await this._sql.reserve();
    await lock`BEGIN`;
    const [row] = await lock<{ got: boolean; pid: number }[]>`
      SELECT pg_try_advisory_xact_lock(hashtextextended(${lockName(this._schema)}, 0)) AS got, pg_backend_pid() AS pid
    `;
    await lock.unsafe("SAVEPOINT held");
    this._lock = lock;
    this._lockPid = row.pid;
    if (row.got) return true;
    this._lock = null;
    await lock`COMMIT`;
    lock.release();
    return false;
  }

  async release(): Promise<void> {
    const lock = this._lock;
    if (!lock) return;
    this._lock = null;
    const isHeld = await this.stillLocked(this._sql).catch(() => false);
    this._lockPid = 0;
    if (!isHeld) return;
    const freed = lock`COMMIT`.then(() => lock.release());
    freed.catch((err) => logger.debug("indexer", `could not free the job lock for ${this._schema}`, err));
    await Promise.race([freed.catch(() => {}), Bun.sleep(RELEASE_WITHIN_MS)]);
  }

  protected async stillLocked(sql: PgSql | TransactionSql): Promise<boolean> {
    const held = await sql`SELECT 1 FROM pg_locks WHERE locktype = 'advisory' AND granted AND pid = ${this._lockPid}`;
    return held.length > 0;
  }

  async close(): Promise<void> {
    await this._sql.end({ timeout: 5 });
  }

  async state(): Promise<WordState> {
    const sql = this._sql;
    const [row] = await sql<
      { born: string; ready: boolean; build_asked: string; typical_length: number; fresh: string; last: string | null }[]
    >`
      SELECT s.born, s.ready, s.build_asked, s.typical_length, f.fresh, f.last
      FROM ${sql(this._schema)}.word_state s
      CROSS JOIN (
        SELECT count(*) AS fresh, max(page) AS last FROM ${sql(this._schema)}.word_fresh WHERE word = ''
      ) f
      WHERE s.id = 1
    `;
    this._born = row.born;
    const segments = await sql<{ id: string; pages: string; max_page: string }[]>`
      SELECT id, pages, max_page FROM ${sql(this._schema)}.word_segments WHERE retired_at IS NULL
    `;
    return {
      ready: row.ready,
      buildAsked: Number(row.build_asked),
      typicalLength: row.typical_length,
      freshPages: Number(row.fresh),
      maxPage: Math.max(Number(row.last ?? 0), ...segments.map((s) => Number(s.max_page))),
      segments: segments.map((s) => ({ id: Number(s.id), pages: Number(s.pages) })),
    };
  }

  private async _dropTables(id: number): Promise<void> {
    const sql = this._sql;
    await sql.begin(async (tx) => {
      await tx.unsafe(`SET LOCAL lock_timeout = '${LOCK_TIMEOUT}'`);
      await tx`DROP TABLE IF EXISTS ${tx(this._schema)}.${tx(blockTable(id))}, ${tx(this._schema)}.${tx(ownTable(id))}`;
      await tx`DELETE FROM ${tx(this._schema)}.word_segments WHERE id = ${id}`;
    });
  }

  async sweep(): Promise<void> {
    const sql = this._sql;
    const rows = await sql<{ id: string }[]>`
      SELECT t.id FROM (
        SELECT DISTINCT substring(tablename FROM '^words_([0-9]+)_(?:block|own)$')::bigint AS id
        FROM pg_tables WHERE schemaname = ${this._schema} AND tablename ~ '^words_[0-9]+_(block|own)$'
      ) t
      LEFT JOIN ${sql(this._schema)}.word_segments s ON s.id = t.id
      WHERE s.id IS NULL OR s.retired_at < ${Date.now() - RETIRED_GRACE_MS}
    `;
    for (const row of rows) await this._dropTables(Number(row.id));
  }

  async nextGeneration(): Promise<number> {
    const sql = this._sql;
    const [row] = await sql<{ generation: string }[]>`
      UPDATE ${sql(this._schema)}.word_state
      SET generation = generation + 1
      WHERE id = 1 RETURNING generation
    `;
    return Number(row.generation) - 1;
  }

  async pagesAfter(id: number, limit: number): Promise<PageText[]> {
    const sql = this._sql;
    const rows = await this._shelf.open(await sql<(PageText & MaybePacked)[]>`
      (SELECT id, title, snippet, url, NULL::bytea AS packed FROM ${sql(this._schema)}.urls
        WHERE id > ${id} ORDER BY id LIMIT ${limit})
      UNION ALL
      (SELECT id, '', '', '', data FROM ${sql(this._schema)}.pages WHERE id > ${id} ORDER BY id LIMIT ${limit})
      ORDER BY id LIMIT ${limit}
    `, true);
    return rows.map((r) => ({ ...r, id: Number(r.id) }));
  }

  private async _landed(table: string, copied: Promise<unknown>): Promise<void> {
    let quiet = 0;
    for (;;) {
      const done = await Promise.race([copied.then(() => true), Bun.sleep(COPY_CHECK_MS).then(() => false)]);
      if (done) return;
      const [{ busy }] = await this._sql<{ busy: boolean }[]>`
        SELECT EXISTS (
          SELECT 1 FROM pg_stat_activity
          WHERE application_name = ${workerName(this._schema)} AND state = 'active'
            AND pid <> pg_backend_pid() AND strpos(query, ${table}) > 0
        ) AS busy
      `;
      quiet = busy ? 0 : quiet + 1;
      if (quiet >= COPY_LOST_CHECKS) throw new Error(`postgres dropped the copy into ${table}`);
    }
  }

  private async _copyInto(table: string) {
    const sql = this._sql;
    const stream = await sql`COPY ${sql(this._schema)}.${sql(table)} FROM STDIN`.writable();
    const failed = new Promise<never>((_, reject) => stream.once("error", reject));
    failed.catch(() => {});
    let chunk = "";
    const send = async (): Promise<void> => {
      if (!chunk) return;
      const flowing = stream.write(chunk);
      chunk = "";
      if (!flowing) await Promise.race([new Promise((r) => stream.once("drain", r)), failed]);
    };
    return {
      add: async (line: string): Promise<void> => {
        chunk += `${line}\n`;
        if (chunk.length > COPY_CHUNK) await send();
      },
      end: async (): Promise<void> => {
        await send();
        const finished = new Promise((r) => stream.once("finish", r));
        stream.end();
        await this._landed(table, Promise.race([finished, failed]));
      },
    };
  }

  async sink(id: number): Promise<SegmentSink> {
    const sql = this._sql;
    const block = sql`${sql(this._schema)}.${sql(blockTable(id))}`;
    const own = sql`${sql(this._schema)}.${sql(ownTable(id))}`;
    await sql`CREATE TABLE ${block} (first TEXT COLLATE "C" NOT NULL, data BYTEA NOT NULL)`;
    await sql`CREATE TABLE ${own} (word TEXT COLLATE "C" NOT NULL, docs BIGINT NOT NULL, list BYTEA NOT NULL)`;
    await sql`ALTER TABLE ${block} ALTER data SET STORAGE MAIN`;
    await sql`ALTER TABLE ${own} ALTER list SET STORAGE EXTERNAL`;
    const blocks = await this._copyInto(blockTable(id));
    const owns = await this._copyInto(ownTable(id));
    return {
      own: (word, docs, list) => owns.add(`${_escape(word)}\t${docs}\t${_hex(list)}`),
      block: (first, data) => blocks.add(`${_escape(first)}\t${_hex(data)}`),
      close: async () => {
        await blocks.end();
        await owns.end();
        await sql`CREATE UNIQUE INDEX ON ${block} (first)`;
        await sql`CREATE UNIQUE INDEX ON ${own} (word) INCLUDE (docs)`;
        await sql`ANALYZE ${block}`;
        await sql`ANALYZE ${own}`;
      },
    };
  }

  async freshSource(generation: number): Promise<MergeSource> {
    return new PgFreshSource(this._sql, this._schema, generation);
  }

  async segmentSources(id: number): Promise<MergeSource[]> {
    return [new PgBlockSource(this._sql, this._schema, id), new PgOwnSource(this._sql, this._schema, id)];
  }

  async publish({ segment, retired, generation, buildAnswered }: Publication): Promise<void> {
    const sql = this._sql;
    await sql.begin(async (tx) => {
      if (retired.length) {
        await tx`
          UPDATE ${tx(this._schema)}.word_segments SET retired_at = ${Date.now()} WHERE id = ANY(${retired}::bigint[])
        `;
      }
      if (segment) {
        await tx`
          INSERT INTO ${tx(this._schema)}.word_segments (id, pages, max_page, common)
          VALUES (${segment.id}, ${segment.pages}, ${segment.maxPage}, ${JSON.stringify(segment.common)})
        `;
      }
      const same = await tx`
        UPDATE ${tx(this._schema)}.word_state
        SET ready = ready OR build_asked = ${buildAnswered ?? -1},
          typical_length = COALESCE(${segment?.typicalLength ?? null}::float8, typical_length),
          build_asked = CASE WHEN build_asked = ${buildAnswered ?? -1} THEN 0 ELSE build_asked END
        WHERE id = 1 AND born = ${this._born}
      `;
      if (same.count === 0) throw new Error("the index was cleared while its word lists were being built");
    });
    for (;;) {
      const gone = await sql`
        DELETE FROM ${sql(this._schema)}.word_fresh WHERE ctid = ANY(ARRAY(
          SELECT ctid FROM ${sql(this._schema)}.word_fresh WHERE generation <= ${generation}
          LIMIT ${FRESH_ROWS_PER_DELETE}
        ))
      `;
      if (gone.count === 0) return;
    }
  }

  async discard(id: number): Promise<void> {
    const published = await this._sql`
      SELECT 1 FROM ${this._sql(this._schema)}.word_segments WHERE id = ${id}
    `;
    if (published.length > 0) return;
    await this._dropTables(id);
  }
}
