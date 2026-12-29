import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, readdirSync, writeFileSync } from "fs";
import { join } from "path";
import { useIndexerDir } from "../helpers/indexer-env";

const DIR = useIndexerDir("degoog-word-lists-");

import { PgAdapter } from "../../src/server/indexer/adapters/postgres/adapter";
import { PgWarehouse } from "../../src/server/indexer/adapters/postgres/word-warehouse";
import { SqliteAdapter } from "../../src/server/indexer/adapters/sqlite/adapter";
import { SqliteWarehouse } from "../../src/server/indexer/adapters/sqlite/word-warehouse";
import type { IndexRow } from "../../src/server/indexer/recorders/default";
import type { ExportRow, IndexerAdapter } from "../../src/server/indexer/types/adapter";
import { runInWorker, stopWordUpkeep } from "../../src/server/indexer/words/upkeep";
import { FRESH_PAGES_LIMIT, runWordJob, segmentsToMerge } from "../../src/server/indexer/words/job";
import type { WordWarehouse } from "../../src/server/indexer/words/types";
import { indexerDbForType } from "../../src/server/utils/paths";

const PG_URL = process.env.DEGOOG_TEST_POSTGRES;
const STAMP = crypto.randomUUID().replace(/-/g, "").slice(0, 8);
const TYPE = `words${STAMP}`;
const TMP = join(DIR, "tmp-words");

const page = (n: number, title: string, snippet = "nothing special here"): IndexRow => ({
  query_norm: `seed ${n}`,
  engine_type: TYPE,
  url: `https://site${n}.test/p`,
  url_norm: `site${n}.test/p`,
  source_engine: "TestEngine",
  title,
  snippet,
  thumbnail: null,
  image_url: null,
  is_gif: null,
  duration: null,
  extras_json: null,
  position: 1,
  sources_json: null,
  filters_json: null,
  meta_json: null,
});

const padding = (seed: number): string =>
  Array.from({ length: 100 }, (_, i) => `w${(seed * 31 + i * 17) % 9_973}`).join(" ");

const asImport = (row: IndexRow): ExportRow => ({
  ...row,
  first_seen: 1,
  last_seen: 1,
  source_instance: null,
});

interface Setup {
  name: string;
  enabled: boolean;
  adapter: () => IndexerAdapter;
  warehouse: () => WordWarehouse;
}

const SETUPS: Setup[] = [
  {
    name: "sqlite",
    enabled: true,
    adapter: () => new SqliteAdapter(),
    warehouse: () => new SqliteWarehouse(indexerDbForType(TYPE)),
  },
  {
    name: "postgres",
    enabled: Boolean(PG_URL),
    adapter: () => new PgAdapter(PG_URL!),
    warehouse: () => new PgWarehouse(PG_URL!, TYPE),
  },
];

for (const setup of SETUPS) {
  describe.skipIf(!setup.enabled)(`word lists on ${setup.name}`, () => {
    let adapter: IndexerAdapter;
    let markers = 0;

    const save = (rows: IndexRow[]): Promise<void> => adapter.writeBatch(TYPE, rows, Date.now(), 10);
    const find = async (query: string, minHeld = 0.6): Promise<string[]> =>
      ((await adapter.queryWords(TYPE, query, 200, minHeld)) ?? []).map((r) => new URL(r.url).host);
    const job = async (): Promise<string | undefined> => {
      const warehouse = setup.warehouse();
      try {
        return (await runWordJob(warehouse, TMP, 0))?.task;
      } finally {
        await warehouse.close();
      }
    };
    const build = async (): Promise<void> => {
      await adapter.importRows(TYPE, [asImport(page(9_000 + markers++, "marker"))]);
      expect(await job()).toBe("build");
    };

    beforeAll(async () => {
      adapter = setup.adapter();
      await adapter.boot();
    });

    beforeEach(async () => {
      await adapter.open(TYPE);
      await adapter.clearType(TYPE);
      await adapter.open(TYPE);
    });

    afterAll(async () => {
      await adapter.clearType(TYPE);
      await adapter.close();
    });

    const SHELF = [
      page(1, "Sourdough bread guide", "how to bake bread at home"),
      page(2, "Bread guides for beginners", "flour, water and salt"),
      page(3, "Repairing a bicycle", "tools you need for a flat tyre"),
      page(4, "Café de Flore", "a famous place in Paris"),
      page(5, "東京の天気予報", "明日は雨です"),
      page(6, "Straße und Verkehr", "alles über den Verkehr"),
    ];

    const expectShelf = async (): Promise<void> => {
      expect(await find("sourdough bread for beginners at home", 0.3)).toContain("site1.test");
      expect((await find("bread guide"))[0]).toBe("site1.test");
      expect(await find("bread guide")).toContain("site2.test");
      expect(await find("cafe flore")).toEqual(["site4.test"]);
      expect(await find("天気")).toEqual(["site5.test"]);
      expect(await find("strasse")).toEqual(["site6.test"]);
      expect(await find("quantum chromodynamics")).toEqual([]);
      expect(await find("!!!")).toEqual([]);
    };

    test("finds new pages at once, and the same ones after a build", async () => {
      await save(SHELF);
      await expectShelf();
      await build();
      await expectShelf();
    });

    test("an index from before the lists says so until they are built", async () => {
      await adapter.importRows(TYPE, SHELF.map(asImport));
      expect(await adapter.wordJob(TYPE)).not.toBeNull();
      expect(await job()).toBe("build");
      expect(await adapter.wordJob(TYPE)).toBeNull();
      await expectShelf();
    });

    test("a page that gains words is found by them once, before and after a build", async () => {
      await save([page(1, "Short")]);
      await build();
      await save([page(1, "Short but now about walruses")]);
      expect(await find("walruses")).toEqual(["site1.test"]);
      expect(await find("short")).toEqual(["site1.test"]);
      await build();
      expect(await find("walruses")).toEqual(["site1.test"]);
    });

    test("a page saved while the lists are being built is not lost", async () => {
      await save(SHELF);
      await adapter.importRows(TYPE, [asImport(page(50, "imported"))]);
      const warehouse = setup.warehouse();
      const publish = warehouse.publish.bind(warehouse);
      warehouse.publish = async (...args) => {
        await save([page(60, "Latecomer narwhal")]);
        await publish(...args);
      };
      await runWordJob(warehouse, TMP, 0);
      await warehouse.close();
      expect(await find("narwhal")).toEqual(["site60.test"]);
      await expectShelf();
    });

    test("a build that breaks halfway leaves the old lists working and no leftovers", async () => {
      await save(SHELF);
      await build();
      await adapter.importRows(TYPE, [asImport(page(70, "after the crash"))]);
      const broken = setup.warehouse();
      broken.publish = () => Promise.reject(new Error("power cut"));
      await expect(runWordJob(broken, TMP, 0)).rejects.toThrow("power cut");
      await broken.close();
      await expectShelf();
      expect(existsSync(TMP) ? readdirSync(TMP) : []).toEqual([]);
    });

    test("files left by a killed build are cleared by the next one", async () => {
      mkdirSync(join(TMP, "words-123"), { recursive: true });
      writeFileSync(join(TMP, "words-123", "0"), "half written");
      await save(SHELF);
      await build();
      expect(readdirSync(TMP)).toEqual([]);
      await expectShelf();
    });

    test("a build stopped by force halfway can simply run again", async () => {
      const crowd = Array.from({ length: 3_000 }, (_, i) =>
        asImport(page(i + 20_000, `Crowded shelf ${i}`, `filler${i} ${padding(i)}`)),
      );
      await adapter.importRows(TYPE, [...SHELF.map(asImport), ...crowd]);
      const target = await adapter.wordJob(TYPE);
      const stopped = runInWorker(target!, TMP, 1_000);
      setTimeout(() => void stopWordUpkeep(), 400);
      await expect(stopped).rejects.toThrow("stopping");
      expect(await adapter.queryWords(TYPE, "bicycle", 10, 0.5)).toBeNull();
      for (let i = 0; i < 100 && (await adapter.wordJob(TYPE)); i++) {
        if (!(await job())) await Bun.sleep(100);
      }
      expect(readdirSync(TMP)).toEqual([]);
      await expectShelf();
      expect(await find("filler2999")).toEqual(["site22999.test"]);
    }, 60_000);

    test("clearing the index forgets the lists", async () => {
      await save(SHELF);
      await build();
      await adapter.clearType(TYPE);
      await adapter.open(TYPE);
      expect(await find("bread guide")).toEqual([]);
      await save([page(1, "Starting over")]);
      expect(await find("starting over")).toEqual(["site1.test"]);
    });

    test("deleted pages disappear from results", async () => {
      await save(SHELF);
      await build();
      const hits = await adapter.listHitsForType(TYPE, "bicycle", 10, 0);
      await adapter.deleteHitsForType(TYPE, hits.map((h) => h.id));
      expect(await find("bicycle")).toEqual([]);
    });

    test("many new pages are folded into the lists without reading everything again", async () => {
      await save(SHELF);
      await build();
      const crowd = Array.from({ length: FRESH_PAGES_LIMIT }, (_, i) =>
        page(i + 10_000, `Common topic number ${i}`, `unique${i} words`),
      );
      await save(crowd);
      const before = await find("common topic");
      expect(await adapter.wordJob(TYPE)).not.toBeNull();
      expect(await job()).toBe("compact");
      expect(await adapter.wordJob(TYPE)).toBeNull();
      expect((await find("common topic")).sort()).toEqual(before.sort());
      expect(await find("unique4321")).toEqual(["site14321.test"]);
      await expectShelf();
    }, 60_000);

    test("the background worker builds the same lists", async () => {
      await adapter.importRows(TYPE, SHELF.map(asImport));
      const target = await adapter.wordJob(TYPE);
      const report = await runInWorker(target!, TMP, 0);
      expect(report?.task).toBe("build");
      expect(report?.pages).toBe(SHELF.length);
      await expectShelf();
    }, 30_000);
  });
}

describe.skipIf(!PG_URL)("two degoogs on one postgres", () => {
  test("only one of them builds at a time", async () => {
    const one = new PgWarehouse(PG_URL!, TYPE);
    const two = new PgWarehouse(PG_URL!, TYPE);
    try {
      expect(await one.acquire()).toBe(true);
      expect(await two.acquire()).toBe(false);
      await one.release();
      expect(await two.acquire()).toBe(true);
      await two.release();
    } finally {
      await one.close();
      await two.close();
    }
  });
});

describe("merging lists", () => {
  test("small lists are merged first and a big one is left alone until it is worth it", () => {
    const state = { ready: true, needsBuild: false, typicalLength: 1, maxPage: 0, freshPages: 5_000 };
    const segments = [
      { id: 1, pages: 1_000_000 },
      { id: 2, pages: 5_000 },
      { id: 3, pages: 20_000 },
    ];
    expect(segmentsToMerge({ ...state, segments })).toEqual([2, 3]);
    expect(segmentsToMerge({ ...state, segments: [{ id: 1, pages: 15_000 }] })).toEqual([1]);
  });
});
