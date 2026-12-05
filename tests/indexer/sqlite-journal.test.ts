import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { existsSync, mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { isSqliteWalEnabled } from "../../src/server/indexer/adapters/sqlite/journal";
import { faviconDbPath, SqliteFaviconStore } from "../../src/server/indexer/adapters/sqlite/favicons";
import { SqliteAdapter } from "../../src/server/indexer/adapters/sqlite/adapter";
import { indexerDbForType } from "../../src/server/utils/paths";
import { PNG_BYTES } from "../helpers/favicon-fixtures";

const savedIndexerDir = process.env.DEGOOG_INDEXER_DIR;
const savedWal = process.env.DEGOOG_SQLITE_WAL;
let dir = "";

const _journalMode = (path: string): string => {
  const db = new Database(path, { readwrite: true, create: false });
  const statement = db.prepare("PRAGMA journal_mode");
  const { journal_mode: mode } = statement.get() as { journal_mode: string };
  statement.finalize();
  db.close(true);
  return mode;
};

const _setWal = (value: string | undefined): void => {
  if (value === undefined) delete process.env.DEGOOG_SQLITE_WAL;
  else process.env.DEGOOG_SQLITE_WAL = value;
};

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "degoog-sqlite-journal-"));
  process.env.DEGOOG_INDEXER_DIR = dir;
});

afterEach(() => _setWal(undefined));

afterAll(() => {
  if (savedIndexerDir === undefined) delete process.env.DEGOOG_INDEXER_DIR;
  else process.env.DEGOOG_INDEXER_DIR = savedIndexerDir;
  _setWal(savedWal);
  rmSync(dir, { recursive: true, force: true });
});

describe("DEGOOG_SQLITE_WAL", () => {
  test("write-ahead logging stays on unless the variable turns it off", () => {
    for (const value of [undefined, "", "true", "1", "yes", "on"]) {
      _setWal(value);
      expect(isSqliteWalEnabled()).toBe(true);
    }
    for (const value of ["false", "0", "no", "off", " FALSE "]) {
      _setWal(value);
      expect(isSqliteWalEnabled()).toBe(false);
    }
  });

  test("the favicon store uses a rollback journal when it is off", async () => {
    _setWal("false");
    const store = new SqliteFaviconStore();
    await store.init();
    await store.put({ key: "k", mime: "image/png", data: PNG_BYTES, fetchedAt: Date.now() });
    expect(_journalMode(faviconDbPath())).toBe("delete");
    expect(existsSync(`${faviconDbPath()}-wal`)).toBe(false);
    await store.close();
  });

  test("a database left in WAL mode is switched back when it is reopened with it off", async () => {
    rmSync(faviconDbPath(), { force: true });
    const wal = new Database(faviconDbPath(), { create: true });
    wal.exec("PRAGMA journal_mode = WAL");
    wal.close(true);
    expect(_journalMode(faviconDbPath())).toBe("wal");

    _setWal("false");
    const store = new SqliteFaviconStore();
    await store.init();
    await store.put({ key: "k2", mime: "image/png", data: PNG_BYTES, fetchedAt: Date.now() });
    expect(_journalMode(faviconDbPath())).toBe("delete");
    expect(existsSync(`${faviconDbPath()}-wal`)).toBe(false);
    await store.close();
  });

  test("the indexer databases use a rollback journal when it is off", async () => {
    _setWal("false");
    const adapter = new SqliteAdapter();
    await adapter.open("journal-off");
    expect(_journalMode(indexerDbForType("journal-off"))).toBe("delete");
    await adapter.close();

    _setWal(undefined);
    const walAdapter = new SqliteAdapter();
    await walAdapter.open("journal-on");
    expect(_journalMode(indexerDbForType("journal-on"))).toBe("wal");
    await walAdapter.close();
  });
});
