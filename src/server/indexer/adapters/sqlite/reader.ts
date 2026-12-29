import { Database } from "bun:sqlite";
import type { UrlRow } from "../../types/adapter";
import { FUZZY_CANDIDATE_CAP, SUBSTRING_SCAN_WINDOW } from "../../shared/terms";
import { matchWords } from "../../words/search";
import { buildFtsQuery } from "./fts";
import { FUZZY_SQL, substringSql } from "./statements";
import { SqliteWordStore } from "./word-store";

export type ReadRequest =
  | { op: "words"; query: string; depth: number; minHeld: number }
  | { op: "fuzzy"; type: string; query: string; limit: number; offset: number }
  | { op: "substring"; type: string; query: string; needles: string[]; limit: number; offset: number };

const ROWS_SQL = `
  SELECT id, url, source_engine, title, snippet, thumbnail, image_url, is_gif, duration, extras_json
  FROM urls WHERE id IN (SELECT value FROM json_each(?))`;

const BUSY_TIMEOUT_MS = 5_000;

export class SqliteReader {
  private readonly _db: Database;
  private readonly _words: SqliteWordStore;

  constructor(file: string) {
    this._db = new Database(file, { create: false, readwrite: true });
    this._db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}; PRAGMA query_only = 1`);
    this._words = new SqliteWordStore(this._db, file);
  }

  close(): void {
    this._words.close();
    this._db.close();
  }

  private async _byWords(query: string, depth: number, minHeld: number): Promise<UrlRow[] | null> {
    const ids = await matchWords(this._words, query, { depth, minHeld });
    if (!ids) return null;
    const rows = this._db.query(ROWS_SQL).all(JSON.stringify(ids)) as (UrlRow & { id: number })[];
    const byId = new Map(rows.map(({ id, ...row }) => [id, row]));
    return ids.map((id) => byId.get(id)).filter((r): r is UrlRow => r !== undefined);
  }

  async read(request: ReadRequest): Promise<UrlRow[] | null> {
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
    return this._db
      .query(substringSql(needles.length))
      .all(SUBSTRING_SCAN_WINDOW, ...needles.flatMap((n) => [n, n]), type, query, limit, offset) as UrlRow[];
  }
}
