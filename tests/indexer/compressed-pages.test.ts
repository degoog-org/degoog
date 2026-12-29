import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { Database } from "bun:sqlite";
import { copyFileSync, mkdirSync } from "fs";
import { join } from "path";
import postgres from "postgres";
import { useIndexerDir } from "../helpers/indexer-env";

const DIR = useIndexerDir("degoog-compressed-pages-");

import { PgAdapter } from "../../src/server/indexer/adapters/postgres/adapter";
import { PgPageMover } from "../../src/server/indexer/adapters/postgres/page-mover";
import { writePgRows } from "../../src/server/indexer/adapters/postgres/statements";
import { PgWarehouse } from "../../src/server/indexer/adapters/postgres/word-warehouse";
import { SqliteAdapter } from "../../src/server/indexer/adapters/sqlite/adapter";
import { isSqliteWalEnabled } from "../../src/server/indexer/adapters/sqlite/journal";
import { SqlitePageMover } from "../../src/server/indexer/adapters/sqlite/page-mover";
import { SqliteWarehouse } from "../../src/server/indexer/adapters/sqlite/word-warehouse";
import { getAdapter } from "../../src/server/indexer/db/factory";
import { importFromFile } from "../../src/server/indexer/import/importer";
import { runPageJob, type PageMover } from "../../src/server/indexer/pages/job";
import { mergeTwin, newPage } from "../../src/server/indexer/pages/touch";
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

test("a page saved twice keeps its author when the other copy brings a date", () => {
  const packed = newPage(1, page(1, { extras_json: '{"author":"alice"}' }), 1, 2);
  const plain = newPage(2, page(1, { extras_json: '{"publishedAt":"2026-01-02"}' }), 1, 2);
  expect(JSON.parse(mergeTwin(packed, plain).extras_json!)).toEqual({ author: "alice", publishedAt: "2026-01-02" });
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
    const move = async (isPacking: boolean): Promise<number> => {
      await adapter.pageJob(TYPE, isPacking);
      const mover = setup.mover();
      try {
        for (;;) {
          const report = await runPageJob(mover, isPacking, 0, (run) => run());
          if (report) return report.pages;
          await Bun.sleep(50);
        }
      } finally {
        await mover.close();
      }
    };
    const crash = async (isPacking: boolean): Promise<void> => {
      await adapter.pageJob(TYPE, isPacking);
      const mover = setup.mover();
      while (!(await mover.acquire())) await Bun.sleep(50);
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

    test("new results are saved compressed right away, and hold the same as uncompressed ones", async () => {
      const rounds = [
        Array.from({ length: 60 }, (_, i) => page(i)),
        [page(3), page(3, { query_norm: "other", position: 2 }), page(200), page(200, { title: `${page(200).title} longer zebracorn` })],
        [page(5, { snippet: `${page(5).snippet} with more to say` }), page(13, { extras_json: '{"publishedAt":"2026-01-02"}' })],
      ];
      const results: string[][] = [];
      for (const isPacking of [false, true]) {
        await adapter.clearType(TYPE);
        await adapter.open(TYPE);
        for (const [i, rows] of rounds.entries()) await adapter.writeBatch(TYPE, rows, 1_000 + i, 10, isPacking);
        expect(await adapter.getTypeCounts(TYPE)).toMatchObject({ urls: 61, packed: isPacking ? 61 : 0 });
        expect((await words("zebracorn"))[0]).toBe(page(200).url);
        expect((await words("東京 number12"))[0]).toBe(page(12).url);
        results.push((await dump()).map((row) => JSON.stringify(JSON.parse(row, (_, v) => (typeof v === "string" && v.startsWith("{") ? Object.entries(JSON.parse(v)).sort() : v)))));
      }
      expect(results[1]).toEqual(results[0]);
      expect(await adapter.pageJob(TYPE, true)).toBeNull();
    });

    test("text inside unspaced words is found in compressed pages too", async () => {
      await adapter.writeBatch(TYPE, [page(90_004, { title: "日本東京都内の天気予報", query_norm: "tenki" })], Date.now(), 10, true);
      const find = async (): Promise<string[]> => (await adapter.querySubstring(TYPE, "天気", ["天気"], 10)).map((r) => r.url);
      expect(await find()).toEqual([page(90_004).url]);
      expect(await adapter.querySubstring(TYPE, "tenki", ["天気"], 10)).toEqual([]);
      await move(true);
      expect(await find()).toEqual([page(90_004).url]);
    });

    test("saves and imports into a compressed index leave nothing uncompressed", async () => {
      await move(true);
      await adapter.writeBatch(TYPE, [page(5, { title: `${page(5).title} zebracorn` }), page(90_002)], Date.now(), 10, true);
      const row: ExportRow = { ...page(80_001), first_seen: 1, last_seen: 1, source_instance: null };
      expect(await adapter.importRows(TYPE, [row, { ...row, query_norm: "twice" }, { ...page(3), first_seen: 1, last_seen: 1, source_instance: null }], true)).toMatchObject({ urls: 1 });
      expect(await adapter.getTypeCounts(TYPE)).toMatchObject({ urls: PAGES + 2, packed: PAGES + 2 });
      expect(await words("zebracorn")).toEqual([page(5).url]);
      await restart();
      await adapter.writeBatch(TYPE, [page(90_003, { query_norm: "after restart" })], Date.now(), 10, true);
      expect((await adapter.queryExact(TYPE, "after restart", 10)).map((r) => r.url)).toEqual([page(90_003).url]);
      await move(false);
      expect(await adapter.getTypeCounts(TYPE)).toMatchObject({ urls: PAGES + 3, packed: 0 });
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

    test("admin search through the word lists finds what reading every page would", async () => {
      const long = `${"x".repeat(70)}needle`;
      const odd = [
        page(20_001, { title: "Arch Linux wiki", url: "https://www.archlinux.org/Title/Install?q=a+b" }),
        page(20_002, { title: "中国の東京タワー ภาษาไทย", url: "https://example.org/%E6%9D%B1" }),
        page(20_003, { title: "Große Straße CAFÉ C++", url: `https://example.org/${long}` }),
      ];
      await save(odd);
      await move(true);
      await listWords();
      const fresh = page(20_004, { title: "archlinuxarm just now", url: "http://fresh.example/x" });
      await adapter.writeBatch(TYPE, [fresh], Date.now(), 10, true);
      const pages = [...Array.from({ length: PAGES }, (_, i) => page(i)), ...odd, fresh];
      for (const needle of [
        "linux", "rch lin", "archlinu", "www.arch", "s://www.a", "install?q", "?q=a", "a+b", "東京", "京", "の東", "ภาษา", "ไ",
        "straße", "café", "c++", "needle", long.slice(0, 66), "number77", "umber77 a", "site5.", "https://", "%e6", "&", "nowhere",
      ]) {
        const wanted = pages.filter(({ url, title }) => `${url}\n${title}`.toLowerCase().includes(needle)).length;
        expect([needle, await adapter.countHitsForType(TYPE, needle)]).toEqual([needle, wanted]);
      }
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
      test(`changing your mind while ${isPacking ? "compressing" : "undoing it"} turns around and loses nothing`, async () => {
        if (!isPacking) await move(true);
        await adapter.pageJob(TYPE, isPacking);
        const mover = setup.mover();
        const report = await runPageJob(mover, isPacking, 0, (run) => run(), () => true);
        await mover.close();
        expect(report).toMatchObject({ isCut: true, pages: 1_000 });
        expect(await packed()).toBe(isPacking ? 1_000 : PAGES - 1_000);
        expect(await adapter.pageJob(TYPE, !isPacking)).not.toBeNull();
        await move(!isPacking);
        expect(await packed()).toBe(isPacking ? 0 : PAGES);
        expect(JSON.stringify(await dump())).toBe(before);
        expect((await words("number77"))[0]).toBe(page(77).url);
      });
    }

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

    const olderVersionSaves = async (n: number, title: string): Promise<void> => {
      const id = 5_000_000 + n;
      const { url, url_norm } = page(n);
      const query = page(n).query_norm;
      if (setup.name === "sqlite") {
        const db = new Database(indexerDbForType(TYPE));
        db.query("INSERT INTO urls (id, url_norm, url, source_engine, title, snippet, first_seen, last_seen) VALUES (?, ?, ?, 'x', ?, 's', 1, 2)").run(id, url_norm, url, title);
        for (const q of [query, "older"]) db.query("INSERT INTO query_hits (query_norm, engine_type, url_id, best_position, pos_sum, hit_count, first_seen, last_seen) VALUES (?, ?, ?, 1, 1, 1, 1, 2)").run(q, TYPE, id);
        db.close();
        return;
      }
      const sql = postgres(PG_URL!, { max: 1 });
      await sql`INSERT INTO ${sql(TYPE)}.urls (id, url_norm, url, source_engine, title, snippet, first_seen, last_seen) VALUES (${id}, ${url_norm}, ${url}, 'x', ${title}, 's', 1, 2)`;
      for (const q of [query, "older"]) await sql`INSERT INTO ${sql(TYPE)}.query_hits (query_norm, engine_type, url_id, best_position, pos_sum, hit_count, first_seen, last_seen) VALUES (${q}, ${TYPE}, ${id}, 1, 1, 1, 1, 2)`;
      await sql.end();
    };

    for (const next of ["save", "undo", "compress"] as const) {
      test(`a page an older version saved twice becomes one again on the next ${next}`, async () => {
        await move(true);
        const longer = `${page(5).title} made longer by an older version`;
        await olderVersionSaves(5, longer);
        await olderVersionSaves(6, "short");
        if (next === "save") await save([page(5), page(6)]);
        else await move(next === "compress");
        expect((await adapter.getTypeCounts(TYPE)).urls).toBe(PAGES);
        const [five] = await adapter.queryExact(TYPE, "older", 10).then((rows) => rows.filter((r) => r.url === page(5).url));
        expect(five.title).toBe(longer);
        expect(five.snippet).toBe(page(5).snippet);
        expect((await adapter.queryExact(TYPE, "older", 10)).find((r) => r.url === page(6).url)?.title).toBe(page(6).title);
        expect((await adapter.queryExact(TYPE, "seed 5", 100)).filter((r) => r.url === page(5).url)).toHaveLength(1);
        expect((await adapter.getTypeCounts(TYPE)).hits).toBe(PAGES + 2);
      });
    }

    const savedDetails = async (n: number): Promise<Record<string, string | null>> => {
      const { url_norm, query_norm } = page(n);
      if (setup.name === "sqlite") {
        const db = new Database(indexerDbForType(TYPE));
        const row = db.query("SELECT sources_json, filters_json, meta_json FROM query_hits WHERE query_norm = ? AND url_id = (SELECT id FROM urls WHERE url_norm = ?)").get(query_norm, url_norm);
        db.close();
        return row as Record<string, string | null>;
      }
      const sql = postgres(PG_URL!, { max: 1 });
      const [row] = await sql`SELECT sources_json, filters_json, meta_json FROM ${sql(TYPE)}.query_hits WHERE query_norm = ${query_norm} AND url_id = (SELECT id FROM ${sql(TYPE)}.urls WHERE url_norm = ${url_norm})`;
      await sql.end();
      return { ...row };
    };

    test("joining a page an older version saved twice keeps which engines and filters found it", async () => {
      const details = { sources_json: '["One"]', filters_json: '{"lang":"it"}', meta_json: '{"seen":"yes"}' };
      await save([page(5, details)]);
      await move(true);
      await olderVersionSaves(5, "short");
      await move(false);
      expect(await savedDetails(5)).toEqual(details);
    });

    const damage = async (n: number): Promise<void> => {
      const [{ id }] = (await adapter.listHitsForType(TYPE, page(n).url, 1, 0)) as { id: number }[];
      if (setup.name === "sqlite") {
        const db = new Database(indexerDbForType(TYPE));
        db.query("UPDATE pages SET data = x'00' WHERE id = (SELECT url_id FROM query_hits WHERE id = ?)").run(id);
        db.close();
        return;
      }
      const sql = postgres(PG_URL!, { max: 1 });
      await sql`UPDATE ${sql(TYPE)}.pages SET data = decode('00', 'hex') WHERE id = (SELECT url_id FROM ${sql(TYPE)}.query_hits WHERE id = ${id})`;
      await sql.end();
    };

    test("one unreadable page is left out, and everything around it still works", async () => {
      await listWords();
      await move(true);
      await damage(1_107);
      expect(await adapter.queryExact(TYPE, "seed 7", 100)).toHaveLength(23);
      expect(await words("number1157")).toEqual([page(1_157).url]);
      expect(await adapter.querySubstring(TYPE, "x", ["東京"], 2_000)).toHaveLength(PAGES - 1);
      expect(await adapter.listHitsForType(TYPE, undefined, 2_000, 0)).toHaveLength(PAGES);
      expect(await adapter.countHitsForType(TYPE, "umber1157")).toBe(1);
      expect(await dump()).toHaveLength(PAGES - 1);
      await adapter.importRows(TYPE, [{ ...page(70_000), first_seen: 1, last_seen: 1, source_instance: null }], true);
      await listWords();
      expect(await words("number1157")).toEqual([page(1_157).url]);
      expect(await words("number70000")).toEqual([page(70_000).url]);
    });

    for (const isPacking of [true, false]) {
      test(`an unreadable page comes back when it is saved again ${isPacking ? "compressed" : "uncompressed"}`, async () => {
        await listWords();
        await move(true);
        await damage(7);
        await adapter.writeBatch(TYPE, [page(7, { title: `${page(7).title} zebracorn` }), page(90_005)], Date.now(), 10, isPacking);
        expect(await adapter.getTypeCounts(TYPE)).toMatchObject({ hits: PAGES + 1, urls: PAGES + 1 });
        expect(await adapter.queryExact(TYPE, "seed 7", 100)).toHaveLength(24);
        expect(await words("zebracorn")).toEqual([page(7).url]);
      });
    }

    test("undoing it moves everything but the unreadable page, which stays where it is", async () => {
      await move(true);
      await damage(7);
      await expect(move(false)).rejects.toThrow("1 pages could not be read");
      expect(await adapter.getTypeCounts(TYPE)).toEqual({ hits: PAGES, urls: PAGES, queries: 50, packed: 1 });
      expect(await dump()).toHaveLength(PAGES - 1);
    });

    test("thousands of compressed pages can change in one save", async () => {
      const many = Array.from({ length: 6_000 }, (_, i) => page(i));
      await save(many);
      await move(true);
      await save(many.map((r) => ({ ...r, title: `${r.title} now longer` })));
      expect(await adapter.getTypeCounts(TYPE)).toMatchObject({ urls: 6_000, packed: 0 });
      expect((await adapter.queryExact(TYPE, "seed 7", 1))[0].title).toContain("now longer");
    }, 30_000);

    test("clearing and compressing again never opens pages with the old dictionary", async () => {
      const other = setup.adapter();
      await other.boot();
      await move(true);
      expect(await other.queryExact(TYPE, "seed 7", 100)).toHaveLength(24);
      if (setup.name === "sqlite") await other.close();
      await adapter.clearType(TYPE);
      await adapter.open(TYPE);
      await save(Array.from({ length: PAGES }, (_, i) => page(i, { title: `Another title ${i}` })));
      await move(true);
      expect((await other.queryExact(TYPE, "seed 7", 100)).map((r) => r.title)).toContain("Another title 7");
      await other.close();
    }, 30_000);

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
      const inWorker = () =>
        runInWorker(target!, TMP, 0, "compress", async (fn) => {
          held++;
          return fn();
        });
      let report = await inWorker();
      while (!report) report = await inWorker();
      expect(report).toMatchObject({ task: "compress", pages: PAGES });
      expect(held).toBe(2);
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

describe("a sqlite index in use", () => {
  const open = async (): Promise<SqliteAdapter> => {
    const adapter = new SqliteAdapter();
    await adapter.writeBatch(TYPE, Array.from({ length: PAGES }, (_, i) => page(i)), Date.now(), 10, true);
    return adapter;
  };

  test("counting while it is cleared never breaks later searches", async () => {
    const adapter = await open();
    const all = <T>(ask: () => Promise<T>): Promise<T[]> => Promise.all(Array.from({ length: 8 }, ask));
    await all(() => adapter.queryWords(TYPE, "number7", 10, 0.6));
    const cleared = adapter.clearType(TYPE);
    await all(() => adapter.getTypeCounts(TYPE));
    await cleared;
    await adapter.writeBatch(TYPE, [page(7)], Date.now(), 10, true);
    expect((await all(() => adapter.queryWords(TYPE, "number7", 10, 0.6))).map((rows) => rows?.length)).toEqual(Array(8).fill(1));
    expect((await all(() => adapter.getTypeCounts(TYPE))).map((c) => c.urls)).toEqual(Array(8).fill(1));
    await adapter.clearType(TYPE);
    await adapter.close();
  });

  test.skipIf(!isSqliteWalEnabled())("an export doesn't stop saves or clearing", async () => {
    const adapter = await open();
    const batches = adapter.exportBatches(TYPE, 100)[Symbol.asyncIterator]();
    await batches.next();
    const mover = new Database(indexerDbForType(TYPE));
    mover.exec("UPDATE word_state SET generation = generation + 1");
    mover.close();
    await adapter.writeBatch(TYPE, [page(5_000)], Date.now(), 10, true);
    expect((await adapter.getTypeCounts(TYPE)).urls).toBe(PAGES + 1);
    await adapter.clearType(TYPE);
    await batches.return?.();
    await adapter.open(TYPE);
    expect((await adapter.getTypeCounts(TYPE)).urls).toBe(0);
    await adapter.clearType(TYPE);
    await adapter.close();
  });
});

describe.skipIf(!PG_URL)("a shared postgres", () => {
  beforeEach(async () => {
    const sql = postgres(PG_URL!, { max: 1, onnotice: () => {} });
    await sql`DROP SCHEMA IF EXISTS ${sql(TYPE)} CASCADE`;
    await sql`DROP SCHEMA IF EXISTS degoog_compression CASCADE`;
    await sql.end();
  });

  test("stays compressed until every degoog on it has compression off", async () => {
    const [on, off] = [new PgAdapter(PG_URL!), new PgAdapter(PG_URL!)];
    expect(await off.agreeOnCompression(false)).toBe(false);
    expect(await on.agreeOnCompression(true)).toBe(true);
    expect(await off.agreeOnCompression(false)).toBe(true);
    expect(await on.agreeOnCompression(false)).toBe(false);
    await on.agreeOnCompression(true);
    await on.leaveCompression();
    expect(await off.agreeOnCompression(false)).toBe(false);
    await on.agreeOnCompression(true);
    const sql = postgres(PG_URL!, { max: 1 });
    await sql`UPDATE degoog_compression.marks SET seen_at = now() - interval '16 minutes'`;
    expect(await off.agreeOnCompression(false)).toBe(false);
    await sql.end();
    await Promise.all([on.close(), off.close()]);
  });

  test("lets two degoogs import at the same time", async () => {
    const both = [new PgAdapter(PG_URL!), new PgAdapter(PG_URL!)];
    for (const adapter of both) {
      await adapter.boot();
      await adapter.open(TYPE);
    }
    const rows = (from: number): ExportRow[] =>
      Array.from({ length: 300 }, (_, i) => ({ ...page(from + i), first_seen: 1, last_seen: 1, source_instance: null }));
    for (let round = 0; round < 5; round++) {
      await Promise.all(both.map((adapter, i) => adapter.importRows(TYPE, rows((round * 2 + i) * 1_000))));
    }
    expect((await both[0].getTypeCounts(TYPE)).urls).toBe(3_000);
    await both[0].clearType(TYPE);
    await Promise.all(both.map((adapter) => adapter.close()));
  }, 30_000);

  for (const { name, isPacking, other } of [
    { name: "deleting a page", isPacking: true, other: async (adapter: PgAdapter) => {
      const rows = await adapter.listHitsForType(TYPE, page(5).url, 5, 0);
      await adapter.deleteHitsForType(TYPE, rows.map((r) => r.id));
    } },
    { name: "changing the same page", isPacking: false, other: (adapter: PgAdapter) =>
      adapter.writeBatch(TYPE, [page(5, { query_norm: "mine", title: `${page(5).title} even longer` })], Date.now(), 10) },
  ]) {
    test(`keeps what one degoog saves while another is ${name}`, async () => {
      const adapter = new PgAdapter(PG_URL!);
      const sql = postgres(PG_URL!, { max: 1 });
      await adapter.boot();
      await adapter.writeBatch(TYPE, [page(5), page(6)], Date.now(), 10, true);
      let theirs = Promise.resolve();
      await sql.begin(async (tx) => {
        await writePgRows(tx, TYPE, [page(5, { query_norm: "saved meanwhile", title: `${page(5).title} longer` })], Date.now(), 10, true, isPacking);
        theirs = other(adapter);
        theirs.catch(() => {});
        await Bun.sleep(300);
      });
      await theirs;
      expect((await adapter.queryExact(TYPE, "saved meanwhile", 10)).map((r) => r.url)).toEqual([page(5).url]);
      await adapter.clearType(TYPE);
      await Promise.all([adapter.close(), sql.end()]);
    }, 20_000);
  }

  test("can undo a page whose title postgres could never hold", async () => {
    const adapter = new PgAdapter(PG_URL!);
    await adapter.boot();
    await adapter.writeBatch(TYPE, [page(1, { title: "nul \0 inside" })], Date.now(), 10, true);
    const mover = new PgPageMover(PG_URL!, TYPE);
    while (!(await runPageJob(mover, false, 0, (run) => run()))) await Bun.sleep(50);
    await mover.close();
    expect((await adapter.queryExact(TYPE, "seed 1", 10)).map((r) => r.title)).toEqual(["nul  inside"]);
    await adapter.clearType(TYPE);
    await adapter.close();
  }, 20_000);
});

describe.skipIf(!PG_URL)("a postgres mover that lost its lock", () => {
  test("stops before touching anything and still lets go", async () => {
    const adapter = new PgAdapter(PG_URL!);
    await adapter.boot();
    await adapter.writeBatch(TYPE, Array.from({ length: 2_000 }, (_, i) => page(i)), Date.now(), 10);
    const mover = new PgPageMover(PG_URL!, TYPE);
    while (!(await mover.acquire())) await Bun.sleep(50);
    await mover.start(true);
    await mover.move(true, 0, 500);
    const sql = postgres(PG_URL!, { max: 1 });
    await sql`SELECT pg_terminate_backend(pid) FROM pg_locks WHERE locktype = 'advisory' AND granted
      AND database = (SELECT oid FROM pg_database WHERE datname = current_database())`;
    await Bun.sleep(200);
    await expect(mover.move(true, 500, 500)).rejects.toThrow("took over");
    expect(await adapter.getTypeCounts(TYPE)).toEqual({ hits: 2_000, urls: 2_000, queries: 50, packed: 500 });
    await Promise.all([mover.release(), sql.end()]);
    await mover.close();
    await adapter.clearType(TYPE);
    await adapter.close();
  }, 20_000);
});

describe.skipIf(!PG_URL)("undoing a big postgres index", () => {
  test("builds the old search again without waiting for its own lock", async () => {
    const sql = postgres(PG_URL!, { max: 1 });
    const adapter = new PgAdapter(PG_URL!);
    await adapter.boot();
    await adapter.writeBatch(TYPE, Array.from({ length: 1_500 }, (_, i) => page(i)), Date.now(), 10);
    const mover = new PgPageMover(PG_URL!, TYPE);
    while (!(await runPageJob(mover, true, 0, (run) => run()))) await Bun.sleep(50);
    for (const { name } of await sql<{ name: string }[]>`
      SELECT indexname AS name FROM pg_indexes WHERE schemaname = ${TYPE} AND indexdef LIKE '%USING gin%'
    `) await sql`DROP INDEX ${sql(TYPE)}.${sql(name)}`;
    while (!(await runPageJob(mover, false, 0, (run) => run()))) await Bun.sleep(50);
    await mover.close();
    expect(await sql`SELECT 1 FROM pg_indexes WHERE schemaname = ${TYPE} AND indexdef LIKE '%USING gin%'`).toHaveLength(2);
    expect(await adapter.pageJob(TYPE, false)).toBeNull();
    await adapter.clearType(TYPE);
    await Promise.all([adapter.close(), sql.end()]);
  }, 30_000);
});

describe("compressing a big sqlite index", () => {
  test("a compressed index file can be imported as it is", async () => {
    const adapter = new SqliteAdapter();
    await adapter.open(TYPE);
    await adapter.writeBatch(TYPE, Array.from({ length: 1_500 }, (_, i) => page(i)), Date.now(), 10);
    const mover = new SqlitePageMover(indexerDbForType(TYPE));
    await runPageJob(mover, true, 0, (run) => run());
    await mover.close();
    await adapter.close();
    const copy = join(DIR, "copied.db");
    copyFileSync(indexerDbForType(TYPE), copy);
    const into = `${TYPE}copy`;
    expect(await importFromFile(copy, into)).toEqual({ urls: 1_500, hits: 1_500 });
    const rows = await getAdapter().queryExact(into, "seed 7", 100);
    expect(rows.map((r) => r.title)).toContain(page(7).title);
    await getAdapter().clearType(into);
    await adapter.clearType(TYPE);
    await adapter.close();
  });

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
    await runPageJob(mover, false, 0, (run) => run());
    await mover.close();
    expect(await adapter.pageJob(TYPE, false)).toBeNull();
    expect((await adapter.queryFuzzy(TYPE, "zebracorn", 10)).map((r) => r.url)).toEqual([page(5).url]);
    await adapter.clearType(TYPE);
    await adapter.close();
  });
});
