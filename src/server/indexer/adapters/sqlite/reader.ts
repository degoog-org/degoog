import { Database } from "bun:sqlite";
import type { UrlRow } from "../../types/adapter";
import type { IndexerHitRow } from "../../../../shared/indexer";
import { escapeLike, FUZZY_CANDIDATE_CAP, SUBSTRING_SCAN_WINDOW } from "../../shared/terms";
import { matchWords } from "../../words/search";
import { buildFtsQuery } from "./fts";
import {
  COUNT_ALL_SQL,
  countSearchSql,
  FUZZY_SQL,
  LIST_ALL_SQL,
  listSearchSql,
  substringSql,
  TYPE_COUNTS_SQL,
} from "./statements";
import {
  holdsText,
  MOST_QUERIES,
  type CheckRequest,
  type Holding,
  type PickRequest,
  type ScanRequest,
} from "../../pages/scan";
import { PageSet } from "../../pages/page-set";
import { findEmbedded, type PackedPages } from "../../pages/embedded";
import type { DictionaryShelf, MaybePacked } from "../../pages/shelf";
import { sqliteShelf } from "./page-store";
import { SqliteWordStore } from "./word-store";

export type ReadRequest =
  | ScanRequest
  | CheckRequest
  | PickRequest
  | { op: "queries"; needle: string }
  | { op: "hits"; needle: string; found: Holding; limit: number; offset: number }
  | { op: "hitCount"; needle: string; found: Holding }
  | { op: "typeCounts" }
  | { op: "words"; query: string; depth: number; minHeld: number }
  | { op: "fuzzy"; type: string; query: string; limit: number; offset: number }
  | { op: "substring"; type: string; query: string; needles: string[]; limit: number; offset: number };

const ROWS_SQL = `
  SELECT id, url, source_engine, title, snippet, thumbnail, image_url, is_gif, duration, extras_json, NULL AS packed
  FROM urls WHERE id IN (SELECT value FROM json_each(?1))
  UNION ALL
  SELECT id, '', '', '', '', NULL, NULL, NULL, NULL, NULL, data
  FROM pages WHERE id IN (SELECT value FROM json_each(?1))`;

const PLAIN_SCAN_SQL = `
  SELECT id FROM urls WHERE id > ?1 AND id <= ?2 AND (url LIKE ?3 ESCAPE '\\' OR title LIKE ?3 ESCAPE '\\')`;

const PLAIN_CHECK_SQL = `
  SELECT id FROM urls
  WHERE id IN (SELECT value FROM json_each(?1)) AND (url LIKE ?2 ESCAPE '\\' OR title LIKE ?2 ESCAPE '\\')`;

const QUERIES_SQL = "SELECT query_norm FROM query_hits WHERE query_norm LIKE ?1 ESCAPE '\\' LIMIT ?2";

const ROWS_PER_LOOK = 2_000;

const BUSY_TIMEOUT_MS = 5_000;

export class SqliteReader {
  private readonly _db: Database;
  private readonly _words: SqliteWordStore;
  private readonly _shelf: DictionaryShelf;

  constructor(file: string) {
    this._db = new Database(file, { create: false, readwrite: true });
    this._db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}; PRAGMA query_only = 1`);
    this._shelf = sqliteShelf(this._db);
    this._words = new SqliteWordStore(this._db, file);
  }

  close(): void {
    this._words.close();
    this._db.close();
  }

  private async _byWords(query: string, depth: number, minHeld: number): Promise<UrlRow[] | null> {
    const ids = await matchWords(this._words, query, { depth, minHeld });
    if (!ids) return null;
    const rows = this._shelf.openNow(
      this._db.query(ROWS_SQL).all(JSON.stringify(ids)) as (UrlRow & { id: number } & MaybePacked)[],
    );
    const byId = new Map(rows.map(({ id, ...row }) => [id, row]));
    return ids.map((id) => byId.get(id)).filter((r): r is UrlRow => r !== undefined);
  }

  private async _scan({ needle, after, upTo }: ScanRequest): Promise<number[]> {
    const read = this._db.query("SELECT id, data AS packed FROM pages WHERE id > ? AND id <= ?");
    const readPlain = this._db.query(PLAIN_SCAN_SQL);
    const term = `%${escapeLike(needle)}%`;
    const found: number[] = [];
    for (let from = after; from < upTo; from += ROWS_PER_LOOK) {
      const last = Math.min(upTo, from + ROWS_PER_LOOK);
      for (const [id] of readPlain.values(from, last, term) as [number][]) found.push(id);
      const rows = read.all(from, last) as { id: number; packed: Uint8Array }[];
      await this._shelf.scan(rows, ({ id }, page) => {
        if (holdsText(page, needle)) found.push(id);
      });
      await Bun.sleep(0);
    }
    return found;
  }

  private async _check({ needle, ids }: CheckRequest): Promise<number[]> {
    const wanted = JSON.stringify(ids);
    const plain = this._db.query(PLAIN_CHECK_SQL).values(wanted, `%${escapeLike(needle)}%`) as [number][];
    const found = plain.map(([id]) => id);
    const rows = this._db
      .query("SELECT id, data AS packed FROM pages WHERE id IN (SELECT value FROM json_each(?))")
      .all(wanted) as { id: number; packed: Uint8Array }[];
    await this._shelf.scan(rows, ({ id }, page) => {
      if (holdsText(page, needle)) found.push(id);
    });
    return found;
  }

  private async _pick({ piece, lastId, ...spot }: PickRequest): Promise<Uint8Array | null> {
    const picked = PageSet.upTo(lastId);
    const isWhole = await this._words.holders(piece, spot, (page) => picked.add(page));
    return isWhole ? picked.bits : null;
  }

  private _queries(needle: string): string[] {
    const rows = this._db.query(QUERIES_SQL).values(`%${escapeLike(needle)}%`, MOST_QUERIES + 1) as [string][];
    return rows.map(([query]) => query);
  }

  private _packedPages(): PackedPages {
    return {
      newest: async (before, limit) =>
        this._db.query("SELECT id, data AS packed FROM pages WHERE id < ? ORDER BY id DESC LIMIT ?").all(before, limit) as {
          id: number;
          packed: Uint8Array;
        }[],
      withOtherQuery: async (ids, type, query) =>
        new Set(
          (
            this._db
              .query(
                `SELECT DISTINCT url_id FROM query_hits
                 WHERE url_id IN (SELECT value FROM json_each(?)) AND engine_type = ? AND query_norm != ?`,
              )
              .values(JSON.stringify(ids), type, query) as [number][]
          ).map(([id]) => id),
        ),
    };
  }

  private _hits(needle: string, found: Holding, limit: number, offset: number): IndexerHitRow[] {
    const page = { $limit: limit, $offset: offset };
    const rows = needle
      ? this._db.query(listSearchSql(found.queries !== null)).all({ ...page, ...this._matching(needle, found) })
      : this._db.query(LIST_ALL_SQL).all(page);
    return this._shelf.openNow(rows as (IndexerHitRow & MaybePacked)[], true);
  }

  private _matching(needle: string, { pages, queries }: Holding): Record<string, string> {
    return { $asked: queries ? JSON.stringify(queries) : `%${escapeLike(needle)}%`, $ids: JSON.stringify(pages) };
  }

  private _hitCount(needle: string, found: Holding): number[] {
    const { c } = (
      needle
        ? this._db.query(countSearchSql(found.queries !== null)).get(this._matching(needle, found))
        : this._db.query(COUNT_ALL_SQL).get()
    ) as { c: number };
    return [c];
  }

  private _typeCounts(): number[] {
    const row = this._db.query(TYPE_COUNTS_SQL).get() as Record<"hits" | "plain" | "queries" | "packed", number>;
    return [row.hits, row.plain + row.packed, row.queries, row.packed];
  }

  async read(request: ReadRequest): Promise<UrlRow[] | IndexerHitRow[] | number[] | string[] | Uint8Array | null> {
    if (request.op === "scan") return this._scan(request);
    if (request.op === "check") return this._check(request);
    if (request.op === "pick") return this._pick(request);
    if (request.op === "queries") return this._queries(request.needle);
    if (request.op === "typeCounts") return this._typeCounts();
    if (request.op === "hits") return this._hits(request.needle, request.found, request.limit, request.offset);
    if (request.op === "hitCount") return this._hitCount(request.needle, request.found);
    if (request.op === "words") return this._byWords(request.query, request.depth, request.minHeld);
    const { type, query, limit, offset } = request;
    if (request.op === "fuzzy") {
      const match = buildFtsQuery(query);
      if (!match) return [];
      return this._db
        .query(FUZZY_SQL)
        .all(match, type, query, FUZZY_CANDIDATE_CAP, limit, offset) as UrlRow[];
    }
    const { needles } = request;
    if (needles.length === 0) return [];
    const end = limit + offset;
    const plain = this._db
      .query(substringSql(needles.length))
      .all(SUBSTRING_SCAN_WINDOW, ...needles.flatMap((n) => [n, n]), type, query, end, 0) as UrlRow[];
    const packed = await findEmbedded(this._packedPages(), this._shelf, { type, query, needles, limit: end - plain.length });
    return [...plain, ...packed].slice(offset, end);
  }
}
