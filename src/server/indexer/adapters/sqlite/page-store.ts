import type { Database } from "bun:sqlite";
import type { IndexRow } from "../../recorders/default";
import { urlKey, type Dictionary, type SavedPage } from "../../pages/pack";
import { DictionaryShelf } from "../../pages/shelf";
import { changesPage } from "../../pages/touch";

export const PAGE_TABLES_DDL = [
  "CREATE TABLE IF NOT EXISTS page_dictionaries (id INTEGER PRIMARY KEY, bytes BLOB NOT NULL)",
  `CREATE TABLE IF NOT EXISTS pages (
    id INTEGER PRIMARY KEY,
    url_key BLOB NOT NULL UNIQUE,
    first_seen INTEGER NOT NULL,
    last_seen INTEGER NOT NULL,
    data BLOB NOT NULL
  )`,
  "CREATE TABLE IF NOT EXISTS page_move (id INTEGER PRIMARY KEY CHECK (id = 1), is_big INTEGER NOT NULL)",
  "CREATE INDEX IF NOT EXISTS idx_pages_last_seen ON pages(last_seen)",
];

export const isHalfMoved = (db: Database): boolean =>
  db.query("SELECT 1 FROM page_move WHERE is_big = 1").get() !== null;

export interface OpenPage extends SavedPage {
  id: number;
  first_seen: number;
  last_seen: number;
}

export interface PackedRow {
  id: number;
  first_seen: number;
  last_seen: number;
  packed: Uint8Array;
}

const INSERT_PLAIN = `
  INSERT INTO urls (id, url_norm, url, source_engine, title, snippet, thumbnail, image_url, is_gif, duration,
    extras_json, first_seen, last_seen)
  VALUES ($id, $url_norm, $url, $source_engine, $title, $snippet, $thumbnail, $image_url, $is_gif, $duration,
    $extras_json, $first_seen, $last_seen)`;

export const keyBytes = (urlNorm: string): Buffer => Buffer.from(urlKey(urlNorm), "hex");

export const sqliteShelf = (db: Database): DictionaryShelf =>
  new DictionaryShelf(() => db.query("SELECT id, bytes FROM page_dictionaries").all() as Dictionary[]);

export class PageShelf {
  private readonly _shelf: DictionaryShelf;

  constructor(private readonly _db: Database) {
    this._shelf = sqliteShelf(_db);
  }

  idOf(urlNorm: string): number | null {
    const row = this._db.query("SELECT id FROM pages WHERE url_key = ?").get(keyBytes(urlNorm)) as { id: number } | null;
    return row?.id ?? null;
  }

  private _find(urlNorm: string): OpenPage | null {
    const row = this._db
      .query("SELECT id, first_seen, last_seen, data AS packed FROM pages WHERE url_key = ?")
      .get(keyBytes(urlNorm)) as PackedRow | null;
    return row && this._shelf.openWholeNow([row])[0];
  }

  putPlain(page: OpenPage): void {
    const { id, url_norm, url, source_engine, title, snippet, thumbnail, image_url, is_gif, duration, extras_json } = page;
    this._db.query(INSERT_PLAIN).run({
      $id: id, $url_norm: url_norm, $url: url, $source_engine: source_engine, $title: title, $snippet: snippet,
      $thumbnail: thumbnail, $image_url: image_url, $is_gif: is_gif, $duration: duration, $extras_json: extras_json,
      $first_seen: page.first_seen, $last_seen: page.last_seen,
    });
  }

  unchanged(row: IndexRow, now: number): OpenPage | null {
    const page = this._find(row.url_norm);
    if (!page || !changesPage(page, row, now)) return page;
    this._db.query("DELETE FROM pages WHERE id = ?").run(page.id);
    this.putPlain(page);
    return null;
  }
}
