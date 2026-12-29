import type { Database } from "bun:sqlite";
import type { IndexRow } from "../../recorders/default";
import { growDictionary, newDictionaryId, packPage, urlKey, type Dictionary, type SavedPage } from "../../pages/pack";
import { DictionaryShelf } from "../../pages/shelf";
import { blankPage, changesPage, mergeTwin, newPage, refreshPage, type OpenPage } from "../../pages/touch";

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

export const canPack = (db: Database): boolean =>
  db.query("SELECT 1 FROM word_state WHERE id = 1 AND ready").get() !== null;

export const holdsPages = (db: Database): boolean => db.query("SELECT 1 FROM pages LIMIT 1").get() !== null;

export const bestDictionary = (db: Database): Dictionary | null =>
  db.query("SELECT id, bytes FROM page_dictionaries ORDER BY length(bytes) DESC LIMIT 1").get() as Dictionary | null;

export const saveDictionary = (db: Database, bytes: Uint8Array): Dictionary => {
  const dictionary = { id: newDictionaryId(), bytes };
  db.query("INSERT INTO page_dictionaries (id, bytes) VALUES (?, ?)").run(dictionary.id, bytes);
  return dictionary;
};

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
  private _dictionary: Dictionary | null = null;

  constructor(private readonly _db: Database) {
    this._shelf = sqliteShelf(_db);
  }

  idOf(urlNorm: string): number | null {
    const row = this._db.query("SELECT id FROM pages WHERE url_key = ?").get(keyBytes(urlNorm)) as { id: number } | null;
    return row?.id ?? null;
  }

  private _find(row: SavedPage): OpenPage | null {
    const saved = this._db
      .query("SELECT id, first_seen, last_seen, data AS packed FROM pages WHERE url_key = ?")
      .get(keyBytes(row.url_norm)) as PackedRow | null;
    if (!saved) return null;
    return this._shelf.openWholeNow([saved])[0] ?? blankPage(saved.id, row, saved.first_seen, saved.last_seen);
  }

  putPlain(page: OpenPage): void {
    const { id, url_norm, url, source_engine, title, snippet, thumbnail, image_url, is_gif, duration, extras_json } = page;
    this._db.query(INSERT_PLAIN).run({
      $id: id, $url_norm: url_norm, $url: url, $source_engine: source_engine, $title: title, $snippet: snippet,
      $thumbnail: thumbnail, $image_url: image_url, $is_gif: is_gif, $duration: duration, $extras_json: extras_json,
      $first_seen: page.first_seen, $last_seen: page.last_seen,
    });
  }

  private _joinHits(from: number, into: number): void {
    const both = [into, from];
    this._db.query(`
      UPDATE query_hits AS k SET
        pos_sum = k.pos_sum + o.pos_sum, hit_count = k.hit_count + o.hit_count,
        best_position = MIN(k.best_position, o.best_position),
        first_seen = MIN(k.first_seen, o.first_seen), last_seen = MAX(k.last_seen, o.last_seen),
        sources_json = COALESCE(k.sources_json, o.sources_json),
        filters_json = COALESCE(k.filters_json, o.filters_json),
        meta_json = COALESCE(k.meta_json, o.meta_json)
      FROM query_hits AS o
      WHERE k.url_id = ? AND o.url_id = ? AND o.query_norm = k.query_norm AND o.engine_type = k.engine_type
    `).run(...both);
    this._db.query("UPDATE OR IGNORE query_hits SET url_id = ? WHERE url_id = ?").run(...both);
    this._db.query("DELETE FROM query_hits WHERE url_id = ?").run(from);
  }

  joinTwin(page: OpenPage): boolean {
    const plain = this._db.query("SELECT * FROM urls WHERE url_norm = ?").get(page.url_norm) as OpenPage | null;
    if (!plain) return false;
    const joined = mergeTwin(page, plain);
    this._db.query(`
      UPDATE urls SET title = ?, snippet = ?, thumbnail = ?, image_url = ?, is_gif = ?, duration = ?,
        extras_json = ?, first_seen = ?, last_seen = ? WHERE id = ?
    `).run(
      joined.title, joined.snippet, joined.thumbnail, joined.image_url, joined.is_gif, joined.duration,
      joined.extras_json, joined.first_seen, joined.last_seen, plain.id,
    );
    this._joinHits(page.id, plain.id);
    this._db.query("DELETE FROM pages WHERE id = ?").run(page.id);
    return true;
  }

  joinTwinOf(row: SavedPage): boolean {
    const page = this._find(row);
    return page !== null && this.joinTwin(page);
  }

  learn(rows: SavedPage[]): void {
    this._dictionary = bestDictionary(this._db);
    const grown = growDictionary(this._dictionary?.bytes, rows);
    if (grown) this._dictionary = saveDictionary(this._db, grown);
  }

  private _nextId(): number {
    const { id } = this._db
      .query(
        `SELECT 1 + MAX(
           COALESCE((SELECT seq FROM sqlite_sequence WHERE name = 'urls'), 0),
           COALESCE((SELECT MAX(id) FROM urls), 0),
           COALESCE((SELECT MAX(id) FROM pages), 0)
         ) AS id`,
      )
      .get() as { id: number };
    const { changes } = this._db.query("UPDATE sqlite_sequence SET seq = ? WHERE name = 'urls'").run(id);
    if (changes === 0) this._db.query("INSERT INTO sqlite_sequence (name, seq) VALUES ('urls', ?)").run(id);
    return id;
  }

  private _putPacked(page: OpenPage): void {
    this._db
      .query(
        `INSERT INTO pages (id, url_key, first_seen, last_seen, data) VALUES (?, ?, ?, ?, ?)
         ON CONFLICT(id) DO UPDATE SET last_seen = excluded.last_seen, data = excluded.data`,
      )
      .run(page.id, keyBytes(page.url_norm), page.first_seen, page.last_seen, packPage(page, this._dictionary));
  }

  private _isPlain(urlNorm: string): boolean {
    return this._db.query("SELECT 1 FROM urls WHERE url_norm = ?").get(urlNorm) !== null;
  }

  add(row: SavedPage, firstSeen: number, lastSeen: number): number | null {
    if (this._isPlain(row.url_norm)) return null;
    const page = newPage(this._nextId(), row, firstSeen, lastSeen);
    this._putPacked(page);
    return page.id;
  }

  settle(row: IndexRow, now: number): { page: OpenPage; before: OpenPage | null } | null {
    const before = this._find(row);
    if (before ? this.joinTwin(before) : this._isPlain(row.url_norm)) return null;
    if (before && !changesPage(before, row, now)) return { page: before, before };
    const page = before ? refreshPage(before, row, now) : newPage(this._nextId(), row, now, now);
    this._putPacked(page);
    return { page, before };
  }

  unchanged(row: IndexRow, now: number): OpenPage | null {
    const page = this._find(row);
    if (page && this.joinTwin(page)) return null;
    if (!page || !changesPage(page, row, now)) return page;
    this._db.query("DELETE FROM pages WHERE id = ?").run(page.id);
    this.putPlain(page);
    return null;
  }
}
