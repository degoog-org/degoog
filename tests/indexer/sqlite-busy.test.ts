import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdtempSync, rmSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import { SqliteAdapter } from "../../src/server/indexer/adapters/sqlite/adapter";
import {
  faviconDbPath,
  SqliteFaviconStore,
} from "../../src/server/indexer/adapters/sqlite/favicons";
import { indexerDbForType } from "../../src/server/utils/paths";
import { PNG_BYTES } from "../helpers/favicon-fixtures";

const HOLDER = join(import.meta.dir, "../helpers/hold-lock.ts");
const HOLD_MS = 300;
const savedIndexerDir = process.env.DEGOOG_INDEXER_DIR;
let dir = "";

const _whileLocked = async (
  path: string,
  mode: "WAL" | "DELETE",
  run: () => Promise<void>,
): Promise<void> => {
  const other = Bun.spawn(
    [process.execPath, HOLDER, path, mode, String(HOLD_MS)],
    { stdout: "pipe", stderr: "inherit" },
  );
  const reader = other.stdout.getReader();
  const { value } = await reader.read();
  expect(new TextDecoder().decode(value)).toContain("locked");
  try {
    await run();
  } finally {
    expect(await other.exited).toBe(0);
  }
};

const _icon = (key: string) => ({
  key,
  mime: "image/png",
  data: PNG_BYTES,
  fetchedAt: Date.now(),
});

beforeAll(() => {
  dir = mkdtempSync(join(tmpdir(), "degoog-sqlite-busy-"));
  process.env.DEGOOG_INDEXER_DIR = dir;
});

afterAll(() => {
  if (savedIndexerDir === undefined) delete process.env.DEGOOG_INDEXER_DIR;
  else process.env.DEGOOG_INDEXER_DIR = savedIndexerDir;
  rmSync(dir, { recursive: true, force: true });
});

describe("a file that somebody else is writing to", () => {
  test.each(["WAL", "DELETE"] as const)(
    "an index in %s mode opens as soon as it is free",
    async (mode) => {
      const type = `busy-${mode.toLowerCase()}`;
      const adapter = new SqliteAdapter();
      await _whileLocked(indexerDbForType(type), mode, () =>
        adapter.open(type),
      );
      await adapter.close();
    },
  );

  test.each(["WAL", "DELETE"] as const)(
    "the favicons in %s mode open as soon as they are free",
    async (mode) => {
      rmSync(faviconDbPath(), { force: true });
      const store = new SqliteFaviconStore();
      await _whileLocked(faviconDbPath(), mode, () => store.init());
      await store.close();
    },
  );

  test("a favicon is saved as soon as the file is free", async () => {
    const store = new SqliteFaviconStore();
    await store.init();
    await _whileLocked(faviconDbPath(), "WAL", () => store.put(_icon("late")));
    expect((await store.get("late"))?.mime).toBe("image/png");
    await store.close();
  });
});
