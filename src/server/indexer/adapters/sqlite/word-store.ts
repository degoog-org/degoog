import { Database } from "bun:sqlite";
import { eachEntry, eachPageIn, OWN_ROW_BYTES, readBlock, type PackedWord } from "../../words/codec";
import type { PageText } from "../../words/page-words";
import { fitsPiece, isQuick, FEWEST_CHARS_CUT, type Piece } from "../../words/pieces";
import type {
  FoundList,
  FreshList,
  LongerWord,
  PickSpot,
  WordLookup,
  WordStore,
  WordView,
} from "../../words/types";
import type { DictionaryShelf, MaybePacked } from "../../pages/shelf";
import { sqliteShelf } from "./page-store";
import { segmentFile } from "./word-files";

export const AFTER_EVERYTHING = String.fromCodePoint(0x10ffff);

const LONGER_PER_SEGMENT = 3;
const MOST_BLOCKS = 64;
const BLOCKS_PER_TURN = 2_000;

const OWN_SQL = "SELECT docs, list FROM own WHERE word = ?";
const BLOCK_SQL = "SELECT data FROM block WHERE first <= ? ORDER BY first DESC LIMIT 1";
const LONGER_SQL =
  "SELECT word, docs FROM own WHERE word > ? AND word < ? ORDER BY docs DESC, word LIMIT ?";
const LONGER_BLOCKS_SQL = `
  SELECT data FROM block
  WHERE first >= COALESCE((SELECT first FROM block WHERE first <= ?1 ORDER BY first DESC LIMIT 1), ?1)
    AND first < ?2
  ORDER BY first LIMIT ?3`;
const FRESH_SQL = "SELECT page, score FROM word_fresh WHERE word = ? ORDER BY score DESC, page LIMIT ?";
const LONGER_FRESH_SQL = `
  SELECT word, COUNT(*) AS docs FROM word_fresh
  WHERE word > ? AND word < ? GROUP BY word ORDER BY docs DESC, word LIMIT ?`;

const PIECE_BLOCKS_SQL = `
  SELECT data FROM block
  WHERE first >= COALESCE((SELECT first FROM block WHERE first <= ?1 ORDER BY first DESC LIMIT 1), ?1) AND first <= ?2`;
const LANE_BLOCKS_SQL = "SELECT data FROM block WHERE rowid % ?1 = ?2";

const FITS_SQL: Record<Piece["kind"], string> = {
  whole: "word = ?1",
  start: `word >= ?1 AND word < ?1 || char(${0x10ffff})`,
  end: `(substr(word, -length(?1)) = ?1 OR length(word) >= ${FEWEST_CHARS_CUT})`,
  inside: `(instr(word, ?1) > 0 OR length(word) >= ${FEWEST_CHARS_CUT})`,
};

interface SegmentRow {
  id: number;
  pages: number;
  common: string;
}

export class SqliteWordStore implements WordStore {
  private readonly _files = new Map<number, Database>();
  private readonly _shelf: DictionaryShelf;
  private readonly _common = new Map<number, ReadonlyMap<string, number>>();

  constructor(
    private readonly _db: Database,
    private readonly _indexFile: string,
  ) {
    this._shelf = sqliteShelf(_db);
  }

  close(): void {
    for (const db of this._files.values()) db.close();
    this._files.clear();
    this._common.clear();
  }

  private _segment(id: number): Database {
    let db = this._files.get(id);
    if (!db) {
      db = new Database(segmentFile(this._indexFile, id), { readonly: true });
      this._files.set(id, db);
    }
    return db;
  }

  private _forget(live: Set<number>): void {
    for (const [id, db] of this._files) {
      if (live.has(id)) continue;
      db.close();
      this._files.delete(id);
      this._common.delete(id);
    }
  }

  async view(): Promise<WordView | null> {
    const state = this._db
      .query("SELECT ready, typical_length FROM word_state WHERE id = 1")
      .get() as { ready: number; typical_length: number } | null;
    if (!state?.ready) return null;
    const rows = this._db
      .query("SELECT id, pages FROM word_segments WHERE retired_at IS NULL")
      .all() as SegmentRow[];
    this._forget(new Set(rows.map((r) => r.id)));
    const segments = rows.map(({ id, pages }) => {
      let common = this._common.get(id);
      if (!common) {
        const row = this._db
          .query("SELECT common FROM word_segments WHERE id = ?")
          .get(id) as { common: string };
        common = new Map(JSON.parse(row.common) as [string, number][]);
        this._common.set(id, common);
      }
      return { id, pages, common };
    });
    return { segments, typicalLength: state.typical_length };
  }

  private _find(db: Database, word: string): FoundList | null {
    const own = db.query(OWN_SQL).get(word) as { docs: number; list: Uint8Array } | null;
    if (own) return { word, ...own };
    const block = db.query(BLOCK_SQL).get(word) as { data: Uint8Array } | null;
    return (block && readBlock(block.data).find((w) => w.word === word)) || null;
  }

  private _longer(db: Database, prefix: string): LongerWord[] {
    const end = prefix + AFTER_EVERYTHING;
    const own = db.query(LONGER_SQL).all(prefix, end, LONGER_PER_SEGMENT) as {
      word: string;
      docs: number;
    }[];
    const found = own.map((o) => ({ prefix, ...o }));
    if (own.length === LONGER_PER_SEGMENT && own[own.length - 1].docs > OWN_ROW_BYTES) return found;
    const blocks = db.query(LONGER_BLOCKS_SQL).all(prefix, end, MOST_BLOCKS) as { data: Uint8Array }[];
    for (const { data } of blocks) {
      for (const { word, docs } of readBlock(data)) {
        if (word !== prefix && word.startsWith(prefix)) found.push({ prefix, word, docs });
      }
    }
    return found;
  }

  async lookup(view: WordView, words: string[], prefixes: string[]): Promise<WordLookup> {
    const longer: LongerWord[] = [];
    for (const prefix of prefixes) {
      for (const { id } of view.segments) longer.push(...this._longer(this._segment(id), prefix));
      const fresh = this._db
        .query(LONGER_FRESH_SQL)
        .all(prefix, prefix + AFTER_EVERYTHING, LONGER_PER_SEGMENT) as { word: string; docs: number }[];
      longer.push(...fresh.map((f) => ({ prefix, ...f })));
    }
    return { lists: await this.lists(view, words), longer };
  }

  async lists(view: WordView, words: string[]): Promise<FoundList[]> {
    return view.segments.flatMap(({ id }) => {
      const db = this._segment(id);
      return words.map((w) => this._find(db, w)).filter((f): f is FoundList => f !== null);
    });
  }

  async fresh(words: string[], limit: number): Promise<FreshList[]> {
    const read = this._db.query(FRESH_SQL);
    return words.flatMap((word) => {
      const rows = read.values(word, limit) as [number, number][];
      return rows.length ? [{ word, pages: rows.map((r) => r[0]), scores: rows.map((r) => r[1]) }] : [];
    });
  }

  async pages(ids: number[]): Promise<PageText[]> {
    return this._shelf.openNow(
      this._db
        .query(
          `SELECT id, title, snippet, url, NULL AS packed FROM urls WHERE id IN (SELECT value FROM json_each(?1))
           UNION ALL
           SELECT id, '', '', '', data FROM pages WHERE id IN (SELECT value FROM json_each(?1))`,
        )
        .all(JSON.stringify(ids)) as (PageText & MaybePacked)[],
    );
  }

  private *_rows<Row>(db: Database, sql: string, values: (string | number)[]): Generator<Row> {
    const rows = db.prepare(sql);
    try {
      yield* rows.iterate(...values) as Iterable<Row>;
    } finally {
      rows.finalize();
    }
  }

  private _blocks(db: Database, piece: Piece, { lane, lanes }: PickSpot): Iterable<{ data: Uint8Array }> {
    if (!isQuick(piece)) return this._rows(db, LANE_BLOCKS_SQL, [lanes, lane]);
    const end = piece.kind === "whole" ? piece.text : piece.text + AFTER_EVERYTHING;
    return this._rows(db, PIECE_BLOCKS_SQL, [piece.text, end]);
  }

  async holders(piece: Piece, spot: PickSpot, visit: (page: number) => void): Promise<boolean> {
    const fits = fitsPiece(piece);
    const where = FITS_SQL[piece.kind];
    for (const id of spot.segments) {
      const db = this._segment(id);
      if (spot.lane === 0) {
        const own = this._rows<PackedWord>(db, `SELECT word, docs, list FROM own WHERE ${where}`, [piece.text]);
        for (const { word, docs, list } of own) {
          if (fits(word) && eachEntry(list, Infinity, visit) < docs) return false;
        }
      }
      let read = 0;
      for (const { data } of this._blocks(db, piece, spot)) {
        if (!eachPageIn(data, fits, visit)) return false;
        if (++read % BLOCKS_PER_TURN === 0) await Bun.sleep(0);
      }
    }
    if (spot.lane > 0) return true;
    const fresh = this._rows<{ word: string; page: number }>(
      this._db, `SELECT word, page FROM word_fresh WHERE ${where}`, [piece.text],
    );
    for (const { word, page } of fresh) if (fits(word)) visit(page);
    return true;
  }
}
