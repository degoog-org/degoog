import { Database } from "bun:sqlite";
import type { UrlRow } from "../../types/adapter";
import type { IndexerHitRow } from "../../../../shared/indexer";
import { escapeLike, FUZZY_CANDIDATE_CAP, SUBSTRING_SCAN_WINDOW } from "../../shared/terms";
import { matchWords } from "../../words/search";
import { buildFtsQuery } from "./fts";
import {
  COUNT_ALL_SQL,
  COUNT_SEARCH_SQL,
  FUZZY_SQL,
  LIST_ALL_SQL,
  LIST_SEARCH_SQL,
  substringSql,
  TYPE_COUNTS_SQL,
} from "./statements";
import { holdsText, type ScanRequest } from "../../pages/scan";
import { findEmbedded, type PackedPages } from "../../pages/embedded";
import type { DictionaryShelf, MaybePacked } from "../../pages/shelf";
import { sqliteShelf } from "./page-store";
import { SqliteWordStore } from "./word-store";

export type ReadRequest =
  | ScanRequest
  | { op: "hits"; needle: string; ids: number[]; limit: number; offset: number }
  | { op: "hitCount"; needle: string; ids: number[] }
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

  private _hits(needle: string, ids: number[], limit: number, offset: number): IndexerHitRow[] {
    const page = { $limit: limit, $offset: offset };
    const rows = needle
      ? this._db.query(LIST_SEARCH_SQL).all({ ...page, ...this._matching(needle, ids) })
      : this._db.query(LIST_ALL_SQL).all(page);
    return this._shelf.openNow(rows as (IndexerHitRow & MaybePacked)[]);
  }

  private _matching(needle: string, ids: number[]): Record<string, string> {
    return { $term: `%${escapeLike(needle)}%`, $ids: JSON.stringify(ids) };
  }

  private _hitCount(needle: string, ids: number[]): number[] {
    const { c } = (
      needle ? this._db.query(COUNT_SEARCH_SQL).get(this._matching(needle, ids)) : this._db.query(COUNT_ALL_SQL).get()
    ) as { c: number };
    return [c];
  }

  private _typeCounts(): number[] {
    const row = this._db.query(TYPE_COUNTS_SQL).get() as Record<"hits" | "plain" | "queries" | "packed", number>;
    return [row.hits, row.plain + row.packed, row.queries, row.packed];
  }

  async read(request: ReadRequest): Promise<UrlRow[] | IndexerHitRow[] | number[] | null> {
    if (request.op === "scan") return this._scan(request);
    if (request.op === "typeCounts") return this._typeCounts();
    if (request.op === "hits") return this._hits(request.needle, request.ids, request.limit, request.offset);
    if (request.op === "hitCount") return this._hitCount(request.needle, request.ids);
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
