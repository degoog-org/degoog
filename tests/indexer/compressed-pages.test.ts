import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { mkdirSync } from "fs";
import { join } from "path";
import { useIndexerDir } from "../helpers/indexer-env";

const DIR = useIndexerDir("degoog-compressed-pages-");

import { PgAdapter } from "../../src/server/indexer/adapters/postgres/adapter";
import { PgPageMover } from "../../src/server/indexer/adapters/postgres/page-mover";
import { PgWarehouse } from "../../src/server/indexer/adapters/postgres/word-warehouse";
import { SqliteAdapter } from "../../src/server/indexer/adapters/sqlite/adapter";
import { SqlitePageMover } from "../../src/server/indexer/adapters/sqlite/page-mover";
import { SqliteWarehouse } from "../../src/server/indexer/adapters/sqlite/word-warehouse";
import { runPageJob, type PageMover } from "../../src/server/indexer/pages/job";
import { makeDictionary, packPage, unpackPage, type SavedPage } from "../../src/server/indexer/pages/pack";
import type { IndexRow } from "../../src/server/indexer/recorders/default";
import type { ExportRow, IndexerAdapter } from "../../src/server/indexer/types/adapter";
import type { IndexerConfig } from "../../src/server/indexer/types/config";
import { runWordJob } from "../../src/server/indexer/words/job";
import { runInWorker, stopWordUpkeep } from "../../src/server/indexer/words/upkeep";
import type { WordWarehouse } from "../../src/server/indexer/words/types";
import { indexerDbForType } from "../../src/server/utils/paths";

const PG_URL = process.env.DEGOOG_TEST_POSTGRES;
const TYPE = `pages${crypto.randomUUID().replace(/-/g, "").slice(0, 8)}`;
const TMP = join(DIR, "tmp-pages");
const PAGES = 1_200;
const DAY = 86_400_000;

const page = (n: number, over: Partial<IndexRow> = {}): IndexRow => ({
  query_norm: `seed ${n % 50}`,
  engine_type: TYPE,
  url: `https://site${n}.test/Path?q=${n}`,
  url_norm: `site${n}.test/Path?q=${n}`,
  source_engine: "TestEngine",
  title: `Page number${n} about 東京 & "quotes" \\ \t tabs`,
  snippet: `snippet for number${n}, straße café \n second line`,
  thumbnail: n % 3 ? null : `https://img.test/${n}.png`,
  image_url: n % 5 ? null : "",
  is_gif: n % 7 ? null : 1,
  duration: n % 11 ? null : "1:23",
  extras_json: n % 13 ? null : `{"author":"a${n}"}`,
  position: (n % 9) + 1,
  sources_json: null,
  filters_json: null,
  meta_json: null,
  ...over,
});

const config = (over: Partial<IndexerConfig>): IndexerConfig =>
  ({ pruneEnabled: true, maxAgeDays: 0, maxHits: 0, maxUrls: 0, ...over }) as IndexerConfig;

const SETUPS = [
  {
    name: "sqlite",
    enabled: true,
    adapter: (): IndexerAdapter => new SqliteAdapter(),
    warehouse: (): WordWarehouse => new SqliteWarehouse(indexerDbForType(TYPE)),
    mover: (): PageMover => new SqlitePageMover(indexerDbForType(TYPE)),
  },
  {
    name: "postgres",
    enabled: Boolean(PG_URL),
    adapter: (): IndexerAdapter => new PgAdapter(PG_URL!),
    warehouse: (): WordWarehouse => new PgWarehouse(PG_URL!, TYPE),
    mover: (): PageMover => new PgPageMover(PG_URL!, TYPE),
  },
];

describe("packed pages", () => {
  const saved: SavedPage = { ...page(1), title: "" };

  test("come back exactly, with and without a dictionary", () => {
    const dictionary = { id: 1, bytes: makeDictionary([page(2), page(3)]) };
    expect(unpackPage(packPage(saved, null), undefined)).toEqual(unpackPage(packPage(saved, dictionary), dictionary.bytes));
    const { url, url_norm, title, snippet, thumbnail, image_url, is_gif, duration, source_engine, extras_json } = saved;
    expect(unpackPage(packPage(saved, dictionary), dictionary.bytes)).toEqual({
      url, url_norm, title, snippet, thumbnail, image_url, is_gif, duration, source_engine, extras_json,
    });
  });

  test("a missing dictionary is an error, never a wrong page", () => {
    const dictionary = { id: 1, bytes: makeDictionary([page(2)]) };
    expect(() => unpackPage(packPage(saved, dictionary), undefined)).toThrow("missing");
  });
});

for (const setup of SETUPS) {
  describe.skipIf(!setup.enabled)(`compressed pages on ${setup.name}`, () => {
    let adapter: IndexerAdapter;
    let before: string;

    const save = (rows: IndexRow[], now = Date.now()): Promise<void> => adapter.writeBatch(TYPE, rows, now, 10);
    const dump = async (): Promise<string[]> => {
      const rows: string[] = [];
      for await (const batch of adapter.exportBatches(TYPE, 500)) {
        rows.push(...batch.map((r) => JSON.stringify(Object.entries(r).sort().map(([k, v]) => [k, typeof v === "bigint" ? Number(v) : v]))));
      }
      return rows.sort();
    };
    const listWords = async (): Promise<void> => {
      const warehouse = setup.warehouse();
      try {
        await runWordJob(warehouse, TMP, 0);
      } finally {
        await warehouse.close();
      }
    };
    const move = async (isPacking: boolean): Promise<number | undefined> => {
      await adapter.pageJob(TYPE, isPacking);
      const mover = setup.mover();
      try {
        return (await runPageJob(mover, isPacking, 0, async () => {}))?.pages;
      } finally {
        await mover.close();
      }
    };
    const crash = async (isPacking: boolean): Promise<void> => {
      await adapter.pageJob(TYPE, isPacking);
      const mover = setup.mover();
      await mover.acquire();
      await mover.start(isPacking);
      await mover.move(isPacking, 0, 500);
      await mover.release();
      await mover.close();
    };
    const restart = async (): Promise<void> => {
      await adapter.close();
      adapter = setup.adapter();
      await adapter.boot();
      await adapter.open(TYPE);
    };
    const words = async (query: string): Promise<string[]> =>
      ((await adapter.queryWords(TYPE, query, 100, 0.6)) ?? []).map((r) => r.url);
    const packed = async (): Promise<number> => (await adapter.getTypeCounts(TYPE)).packed;

    beforeAll(async () => {
      mkdirSync(TMP, { recursive: true });
      adapter = setup.adapter();
      await adapter.boot();
    });

    beforeEach(async () => {
      await adapter.open(TYPE);
      await adapter.clearType(TYPE);
      await adapter.open(TYPE);
      await save(Array.from({ length: PAGES }, (_, i) => page(i)));
      before = JSON.stringify(await dump());
    });

    afterAll(async () => {
      await adapter.clearType(TYPE);
      await adapter.close();
    });

    test("compressing and undoing it loses nothing", async () => {
      expect(await move(true)).toBe(PAGES);
      expect(await adapter.getTypeCounts(TYPE)).toEqual({ hits: PAGES, urls: PAGES, queries: 50, packed: PAGES });
      expect(JSON.stringify(await dump())).toBe(before);
      expect(await move(false)).toBe(PAGES);
      expect(await packed()).toBe(0);
      expect(JSON.stringify(await dump())).toBe(before);
      expect((await adapter.queryFuzzy(TYPE, "number77", 10)).map((r) => r.url)).toContain(page(77).url);
    });

    test("search answers the same before and after", async () => {
      const answers = [await words("number77"), await words("東京 number12"), await adapter.queryExact(TYPE, "seed 7", 100)];
      await move(true);
      expect([await words("number77"), await words("東京 number12"), await adapter.queryExact(TYPE, "seed 7", 100)]).toEqual(answers);
      expect((answers[0] as string[])[0]).toBe(page(77).url);
    });

    test("admin search finds any piece of text, and delete and counts still work", async () => {
      await move(true);
      const rows = await adapter.listHitsForType(TYPE, "UMBER77", 20, 0);
      const wanted = [77, ...Array.from({ length: 10 }, (_, i) => 770 + i)].map((n) => page(n).url);
      expect(rows.map((r) => r.url).sort()).toEqual(wanted.sort());
      expect(await adapter.countHitsForType(TYPE, "umber77")).toBe(11);
      expect(rows[0].title).toContain("number77");
      await adapter.deleteHitsForType(TYPE, rows.map((r) => r.id));
      expect(await packed()).toBe(PAGES - 11);
      expect(await adapter.queryExact(TYPE, "seed 27", 100)).toHaveLength(22);
    });

    test("a page seen again keeps its number, and a longer text wins", async () => {
      await move(true);
      await save([page(5, { query_norm: "again" })]);
      expect(await packed()).toBe(PAGES);
      await save([page(5, { query_norm: "again", title: `${page(5).title} zebracorn` })]);
      expect(await packed()).toBe(PAGES - 1);
      expect(await words("zebracorn")).toEqual([page(5).url]);
      expect((await adapter.queryExact(TYPE, "seed 5", 100)).filter((r) => r.url === page(5).url)).toHaveLength(1);
      expect((await adapter.queryExact(TYPE, "again", 100))[0].title).toContain("zebracorn");
    });

    test("new pages never take the number of a compressed one", async () => {
      await move(true);
      await restart();
      await save([page(90_001, { query_norm: "brand new" })]);
      expect((await adapter.queryExact(TYPE, "brand new", 10)).map((r) => r.url)).toEqual([page(90_001).url]);
      expect((await adapter.getTypeCounts(TYPE)).urls).toBe(PAGES + 1);
    });

    test("importing joins pages that are already compressed", async () => {
      await listWords();
      await move(true);
      const row = (n: number): ExportRow => ({ ...page(n, { query_norm: "imported" }), first_seen: 1, last_seen: 1, source_instance: null });
      expect(await adapter.importRows(TYPE, [row(3), row(80_000)])).toEqual({ urls: 1, hits: 2 });
      expect((await adapter.queryExact(TYPE, "imported", 10)).map((r) => r.url).sort()).toEqual([page(3).url, page(80_000).url].sort());
      expect((await words("number77"))[0]).toBe(page(77).url);
      await listWords();
      expect(await words("number80000")).toEqual([page(80_000).url]);
      expect((await words("number77"))[0]).toBe(page(77).url);
    });

    test("word lists can be built from compressed pages", async () => {
      await move(true);
      await adapter.importRows(TYPE, [{ ...page(70_000), first_seen: 1, last_seen: 1, source_instance: null }]);
      await listWords();
      expect(await words("number500")).toEqual([page(500).url]);
    });

    for (const isPacking of [true, false]) {
      test(`a crash halfway through ${isPacking ? "compressing" : "undoing it"} loses nothing`, async () => {
        if (!isPacking) await move(true);
        await crash(isPacking);
        await restart();
        expect(JSON.stringify(await dump())).toBe(before);
        expect((await words("number77"))[0]).toBe(page(77).url);
        expect(await words("number1100")).toEqual([page(1100).url]);
        await save([page(5, { title: `${page(5).title} zebracorn` }), page(1_150, { title: `${page(1_150).title} zebracorn` })]);
        expect((await words("zebracorn")).sort()).toEqual([page(1_150).url, page(5).url].sort());
        await move(isPacking);
        await restart();
        expect((await adapter.getTypeCounts(TYPE)).urls).toBe(PAGES);
        expect((await words("zebracorn")).sort()).toEqual([page(1_150).url, page(5).url].sort());
      });
    }

    test("pruning counts and removes compressed pages too", async () => {
      await move(true);
      await save([page(60_000, { query_norm: "newest" })], Date.now() + DAY);
      await adapter.pruneType(TYPE, config({ maxUrls: 100 }));
      expect((await adapter.getTypeCounts(TYPE)).urls).toBe(100);
      expect(await adapter.queryExact(TYPE, "newest", 10)).toHaveLength(1);
      await adapter.pruneType(TYPE, config({ maxHits: 10 }));
      expect(await adapter.getTypeCounts(TYPE)).toMatchObject({ hits: 10, urls: 10 });
    });

    test("runs in a worker, which waits until saves are held", async () => {
      const target = await adapter.pageJob(TYPE, true);
      let held = 0;
      const report = await runInWorker(target!, TMP, 0, "compress", async (fn) => {
        held++;
        return fn();
      });
      expect(report).toMatchObject({ task: "compress", pages: PAGES });
      expect(held).toBe(1);
      await stopWordUpkeep();
    });

    test("too few new pages wait, and an empty index has nothing to undo", async () => {
      await move(true);
      expect(await adapter.pageJob(TYPE, true)).toBeNull();
      await move(false);
      expect(await adapter.pageJob(TYPE, false)).toBeNull();
    });
  });
}

describe("compressing a big sqlite index", () => {
  test("a crash after the old search was emptied keeps every later save working", async () => {
    const adapter = new SqliteAdapter();
    await adapter.open(TYPE);
    await adapter.writeBatch(TYPE, Array.from({ length: 2_000 }, (_, i) => page(i)), Date.now(), 10);
    await adapter.pageJob(TYPE, true);
    const db = new Database(indexerDbForType(TYPE));
    db.exec("UPDATE page_move SET is_big = 1");
    for (const name of ["urls_ai", "urls_ad", "urls_au"]) db.exec(`DROP TRIGGER ${name}`);
    db.exec("INSERT INTO urls_fts(urls_fts) VALUES('delete-all')");
    db.close();
    await adapter.close();
    await adapter.writeBatch(TYPE, [page(5, { title: `${page(5).title} zebracorn` })], Date.now(), 10);
    expect(await adapter.pageJob(TYPE, false)).not.toBeNull();
    const mover = new SqlitePageMover(indexerDbForType(TYPE));
    await runPageJob(mover, false, 0, async () => {});
    await mover.close();
    expect(await adapter.pageJob(TYPE, false)).toBeNull();
    expect((await adapter.queryFuzzy(TYPE, "zebracorn", 10)).map((r) => r.url)).toEqual([page(5).url]);
    await adapter.clearType(TYPE);
    await adapter.close();
  });
});
