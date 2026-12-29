import { describe, test, expect, beforeEach } from "bun:test";
import { Database } from "bun:sqlite";
import { rmSync } from "fs";
import { join } from "path";
import { useIndexerDir } from "../helpers/indexer-env";

const SHARED = useIndexerDir("degoog-sqlite-migrate-tests-");

import { SqliteAdapter } from "../../src/server/indexer/adapters/sqlite/adapter";

const TYPE = "legacy";
const DB_FILE = join(SHARED, `index-${TYPE}.db`);

const LEGACY_DDL = [
  `CREATE TABLE urls (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    url_norm TEXT NOT NULL UNIQUE,
    url TEXT NOT NULL,
    source_engine TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL DEFAULT '',
    snippet TEXT NOT NULL DEFAULT '',
    thumbnail TEXT,
    image_url TEXT,
    is_gif INTEGER,
    duration TEXT,
    extras_json TEXT,
    first_seen INTEGER NOT NULL DEFAULT 0,
    last_seen INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE query_hits (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    query_norm TEXT NOT NULL,
    engine_type TEXT NOT NULL,
    url_id INTEGER NOT NULL REFERENCES urls(id) ON DELETE CASCADE,
    best_position INTEGER NOT NULL DEFAULT 9999,
    pos_sum INTEGER NOT NULL DEFAULT 9999,
    hit_count INTEGER NOT NULL DEFAULT 1,
    first_seen INTEGER NOT NULL,
    last_seen INTEGER NOT NULL
  )`,
];

const seed = (): void => {
  const db = new Database(DB_FILE, { create: true });
  for (const sql of LEGACY_DDL) db.exec(sql);
  db.exec(
    `INSERT INTO urls (id, url_norm, url) VALUES (1, 'example.com/a', 'https://example.com/a')`,
  );
  db.exec(
    `INSERT INTO query_hits (id, query_norm, engine_type, url_id, best_position, pos_sum, hit_count, first_seen, last_seen)
     VALUES (1, 'q', 'web', 1, 2, 17, 4, 1000, 2000)`,
  );
  db.exec("PRAGMA user_version = 0");
  db.close();
};

const posSum = (): number => {
  const db = new Database(DB_FILE, { readonly: true });
  const row = db.prepare("SELECT pos_sum FROM query_hits WHERE id = 1").get() as {
    pos_sum: number;
  };
  db.close();
  return row.pos_sum;
};

describe("sqlite query_hits migration", () => {
  beforeEach(() => {
    rmSync(DB_FILE, { force: true });
  });

  test("keeps cumulative pos_sum when the column already exists", async () => {
    seed();
    const adapter = new SqliteAdapter();
    await adapter.open(TYPE);
    await adapter.close();
    expect(posSum()).toBe(17);
  });

  test("backfills pos_sum only when the column was missing", async () => {
    const db = new Database(DB_FILE, { create: true });
    for (const sql of LEGACY_DDL) db.exec(sql);
    db.exec("ALTER TABLE query_hits DROP COLUMN pos_sum");
    db.exec(
      `INSERT INTO urls (id, url_norm, url) VALUES (1, 'example.com/a', 'https://example.com/a')`,
    );
    db.exec(
      `INSERT INTO query_hits (id, query_norm, engine_type, url_id, best_position, hit_count, first_seen, last_seen)
       VALUES (1, 'q', 'web', 1, 2, 4, 1000, 2000)`,
    );
    db.exec("PRAGMA user_version = 0");
    db.close();

    const adapter = new SqliteAdapter();
    await adapter.open(TYPE);
    await adapter.close();
    expect(posSum()).toBe(8);
  });

  test("leaves an already migrated database untouched", async () => {
    seed();
    const first = new SqliteAdapter();
    await first.open(TYPE);
    await first.close();

    const db = new Database(DB_FILE);
    db.exec("UPDATE query_hits SET pos_sum = 42 WHERE id = 1");
    db.close();

    const second = new SqliteAdapter();
    await second.open(TYPE);
    await second.close();
    expect(posSum()).toBe(42);
  });

  test("replaces the old trigger, so seeing a page again leaves the search entry alone", async () => {
    seed();
    const old = new Database(DB_FILE);
    old.exec("CREATE VIRTUAL TABLE urls_fts USING fts5(title, snippet, url, content='urls', content_rowid='id')");
    old.exec("INSERT INTO urls_fts(urls_fts) VALUES('rebuild')");
    old.exec(`CREATE TRIGGER urls_au AFTER UPDATE ON urls BEGIN
      INSERT INTO urls_fts(urls_fts, rowid, title, snippet, url)
      VALUES('delete', old.id, old.title, old.snippet, old.url);
      INSERT INTO urls_fts(rowid, title, snippet, url)
      VALUES (new.id, new.title, new.snippet, new.url);
    END`);
    old.exec("PRAGMA user_version = 1");
    old.close();

    const adapter = new SqliteAdapter();
    await adapter.open(TYPE);
    await adapter.close();

    const db = new Database(DB_FILE);
    const segments = (): string =>
      JSON.stringify(db.query("SELECT id, length(block) AS size FROM urls_fts_data").all());
    const matches = (word: string): number => db.query("SELECT rowid FROM urls_fts WHERE urls_fts MATCH ?").all(word).length;
    const before = segments();
    db.exec("UPDATE urls SET last_seen = last_seen + 1");
    expect(segments()).toBe(before);
    db.exec("UPDATE urls SET title = 'walrus'");
    expect(matches("walrus")).toBe(1);
    db.close();
  });
});
