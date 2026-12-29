import { statfsSync, statSync } from "fs";
import { dirname } from "path";
import { logger } from "../../../utils/logger";
import type { PageMover } from "../../pages/job";
import { isFullDictionary, makeDictionary, packPage, type Dictionary, type SavedPage } from "../../pages/pack";
import { FTS_TRIGGERS_DDL } from "./schema";
import type { OpenPage } from "../../pages/touch";
import { bestDictionary, isHalfMoved, keyBytes, PageShelf, saveDictionary, sqliteShelf, type PackedRow } from "./page-store";
import { SqliteWarehouse } from "./word-warehouse";

const SAMPLE_PAGES = 400;
const BIG_TABLE_PAGES = 50_000;
const CACHE_KB = 64_000;
const SPARE_SHARE = 0.2;
const ROOM_NEEDED = 2.5;

export class SqlitePageMover extends SqliteWarehouse implements PageMover {
  private _dictionary: Dictionary | null = null;
  private _isBig = false;
  private _mustShrink = false;
  private _unread = 0;

  private _sample(): SavedPage[] {
    const { first, last } = this._db.query("SELECT MIN(id) AS first, MAX(id) AS last FROM urls").get() as {
      first: number | null;
      last: number | null;
    };
    if (first === null || last === null) return [];
    const ids = Array.from({ length: SAMPLE_PAGES }, () => first + Math.floor(Math.random() * (last - first + 1)));
    return this._db
      .query("SELECT * FROM urls WHERE id IN (SELECT value FROM json_each(?))")
      .all(JSON.stringify(ids)) as SavedPage[];
  }

  private _loadDictionary(): void {
    const best = bestDictionary(this._db);
    const bytes = isFullDictionary(best?.bytes) ? new Uint8Array() : makeDictionary(this._sample());
    this._dictionary = bytes.length > (best?.bytes.length ?? 0) ? saveDictionary(this._db, bytes) : best;
  }

  private _count(table: "urls" | "pages"): number {
    return (this._db.query(`SELECT COUNT(*) AS c FROM ${table}`).get() as { c: number }).c;
  }

  async start(isPacking: boolean): Promise<void> {
    this._db.exec("PRAGMA foreign_keys = OFF");
    this._db.exec("PRAGMA wal_autocheckpoint = 1000");
    this._db.exec(`PRAGMA cache_size = -${CACHE_KB}`);
    this._mustShrink = this._db.query("SELECT 1 FROM page_move WHERE is_big = 2").get() !== null;
    this._db.exec("INSERT OR IGNORE INTO page_move (id, is_big) VALUES (1, 0)");
    this._isBig = isHalfMoved(this._db) || this._count(isPacking ? "urls" : "pages") >= BIG_TABLE_PAGES;
    if (this._isBig) {
      this._db.transaction(() => {
        for (const name of ["urls_ai", "urls_ad", "urls_au"]) this._db.exec(`DROP TRIGGER IF EXISTS ${name}`);
        this._db.exec("INSERT INTO urls_fts(urls_fts) VALUES('delete-all')");
        this._db.exec("UPDATE page_move SET is_big = 1");
      }).immediate();
    }
    if (isPacking) this._loadDictionary();
  }

  private _pack(after: number, limit: number): number[] {
    const shelf = new PageShelf(this._db);
    const read = this._db.query("SELECT * FROM urls WHERE id > ? ORDER BY id LIMIT ?");
    let rows = read.all(after, limit) as OpenPage[];
    const joined = rows.filter((row) => shelf.joinTwinOf(row));
    if (joined.length > 0) rows = read.all(after, limit) as OpenPage[];
    const put = this._db.query(
      "INSERT INTO pages (id, url_key, first_seen, last_seen, data) VALUES (?, ?, ?, ?, ?)",
    );
    const drop = this._db.query("DELETE FROM urls WHERE id = ?");
    for (const row of rows) {
      put.run(
        row.id, keyBytes(row.url_norm), row.first_seen, row.last_seen, packPage(row, this._dictionary),
      );
      drop.run(row.id);
    }
    return rows.map((r) => r.id);
  }

  private _unpack(after: number, limit: number): number[] {
    const rows = this._db
      .query("SELECT id, first_seen, last_seen, data AS packed FROM pages WHERE id > ? ORDER BY id LIMIT ?")
      .all(after, limit) as PackedRow[];
    const shelf = new PageShelf(this._db);
    const drop = this._db.query("DELETE FROM pages WHERE id = ?");
    const opened = sqliteShelf(this._db).openWholeNow(rows);
    this._unread += rows.length - opened.length;
    for (const page of opened) {
      if (shelf.joinTwin(page)) continue;
      shelf.putPlain(page);
      drop.run(page.id);
    }
    return rows.map((r) => r.id);
  }

  async move(isPacking: boolean, after: number, limit: number): Promise<{ moved: number; last: number }> {
    const ids = this._db
      .transaction(() => (isPacking ? this._pack(after, limit) : this._unpack(after, limit)))
      .immediate();
    return { moved: ids.length, last: ids[ids.length - 1] ?? after };
  }

  private _shrinkFile(): void {
    const { free } = this._db.query("SELECT freelist_count AS free FROM pragma_freelist_count").get() as { free: number };
    const { total } = this._db.query("SELECT page_count AS total FROM pragma_page_count").get() as { total: number };
    if (free < total * SPARE_SHARE) return;
    const used = statSync(this._indexFile).size * (1 - free / total);
    const { bavail, bsize } = statfsSync(dirname(this._indexFile));
    if (bavail * bsize < used * ROOM_NEEDED) {
      logger.warn("indexer", `not enough free disk to shrink ${this._indexFile}, its free space gets reused instead`);
      return;
    }
    this._db.exec(`PRAGMA temp_store_directory = '${dirname(this._indexFile).replaceAll("'", "''")}'`);
    this._db.exec("VACUUM");
    this._db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
  }

  async tidy(): Promise<void> {
    if (this._unread > 0) throw new Error(`${this._unread} pages could not be read, they stay compressed`);
  }

  async finish(isPacking: boolean): Promise<void> {
    if (!this._isBig) {
      if (this._mustShrink) this._shrinkFile();
      this._db.exec("DELETE FROM page_move");
      return;
    }
    this._db.transaction(() => {
      if (isPacking) this._pack(0, BIG_TABLE_PAGES);
      this._db.exec("INSERT INTO urls_fts(urls_fts) VALUES('rebuild')");
      for (const ddl of FTS_TRIGGERS_DDL) this._db.exec(ddl);
      this._db.exec("UPDATE page_move SET is_big = 2");
    }).immediate();
    this._shrinkFile();
    this._db.exec("DELETE FROM page_move");
  }
}
