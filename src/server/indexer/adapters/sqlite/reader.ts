import { Database } from "bun:sqlite";
import type { UrlRow } from "../../types/adapter";
import { FUZZY_CANDIDATE_CAP, SUBSTRING_SCAN_WINDOW } from "../../shared/terms";
import { matchWords } from "../../words/search";
import { buildFtsQuery } from "./fts";
import { FUZZY_SQL, substringSql } from "./statements";
import { holdsText, type ScanRequest } from "../../pages/scan";
import type { DictionaryShelf, MaybePacked } from "../../pages/shelf";
import { sqliteShelf } from "./page-store";
import { SqliteWordStore } from "./word-store";

export type ReadRequest =
  | ScanRequest
  | { op: "words"; query: string; depth: number; minHeld: number }
  | { op: "fuzzy"; type: string; query: string; limit: number; offset: number }
  | { op: "substring"; type: string; query: string; needles: string[]; limit: number; offset: number };

const ROWS_SQL = `
  SELECT id, url, source_engine, title, snippet, thumbnail, image_url, is_gif, duration, extras_json, NULL AS packed
  FROM urls WHERE id IN (SELECT value FROM json_each(?1))
  UNION ALL
  SELECT id, '', '', '', '', NULL, NULL, NULL, NULL, NULL, data
  FROM pages WHERE id IN (SELECT value FROM json_each(?1))`;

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
    const found: number[] = [];
    for (let from = after; from < upTo; from += ROWS_PER_LOOK) {
      const rows = read.all(from, Math.min(upTo, from + ROWS_PER_LOOK)) as { id: number; packed: Uint8Array }[];
      await this._shelf.scan(rows, ({ id }, page) => {
        if (holdsText(page, needle)) found.push(id);
      });
      await Bun.sleep(0);
    }
    return found;
  }

  async read(request: ReadRequest): Promise<UrlRow[] | number[] | null> {
    if (request.op === "scan") return this._scan(request);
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
