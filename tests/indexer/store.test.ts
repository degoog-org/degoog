import { describe, test, expect, beforeAll, beforeEach } from "bun:test";
import { Database } from "bun:sqlite";
import { join } from "path";
import { useIndexerDir } from "../helpers/indexer-env";

const SHARED = useIndexerDir("degoog-indexer-tests-");

import { keyBytes } from "../../src/server/indexer/adapters/sqlite/page-store";
import { normalizeUrl } from "../../src/server/search/url-normalize";
import { clearAll } from "../../src/server/indexer/store/admin";
import { countHits, deleteHits, listHits } from "../../src/server/indexer/store/hits";
import { dateRangeOf } from "../../src/server/indexer/shared/date-range";
import { queryIndex } from "../../src/server/indexer/store/query";
import { recordResults } from "../../src/server/indexer/store/record";
import { getStats, wipeStatsCache } from "../../src/server/indexer/store/stats";
import { flushQueue, prunePass } from "../../src/server/indexer/queue/queue";
import { setInstanceSettings } from "../../src/server/utils/settings/server-settings";
import type { SearchResult } from "../../src/shared/search-types";

const TYPE = "web";

const mk = (n: number, host = "example.com"): SearchResult => ({
  title: `Title ${n}`,
  url: `https://${host}/page-${n}`,
  snippet: `snippet ${n}`,
  source: "TestEngine",
});

interface RawHit {
  sources_json: string | null;
  filters_json: string | null;
  meta_json: string | null;
  pos_sum: number;
  hit_count: number;
  best_position: number;
}

const readHit = (type: string, urlPart: string): RawHit | null => {
  const db = new Database(join(SHARED, `index-${type}.db`), { readonly: true });
  try {
    return db
      .prepare(
        `SELECT h.sources_json, h.filters_json, h.meta_json,
                h.pos_sum, h.hit_count, h.best_position
         FROM query_hits h LEFT JOIN urls u ON u.id = h.url_id LEFT JOIN pages p ON p.id = h.url_id
         WHERE u.url LIKE ? OR p.url_key = ?`,
      )
      .get(`%${urlPart}%`, keyBytes(normalizeUrl(`https://${urlPart}/page-1`))) as RawHit | null;
  } finally {
    db.close();
  }
};

const targetAt = (target: SearchResult, pos: number): SearchResult[] => {
  const rows: SearchResult[] = [];
  for (let i = 0; i < pos; i++) rows.push(mk(1000 + i, `filler${i}.test`));
  rows.push(target);
  return rows;
};

const orderOf = (urls: string[], part: string): number =>
  urls.findIndex((u) => u.includes(part));

const baseSettings = async (over: Record<string, string> = {}): Promise<void> => {
  await setInstanceSettings({
    degoogIndexerEnabled: "true",
    degoogIndexerMaxPerSearch: "30",
    degoogIndexerMaxUrls: "0",
    degoogIndexerMaxHits: "0",
    degoogIndexerPruneEnabled: "true",
    degoogIndexerFuzzyEnabled: "false",
    degoogIndexerQueryLimit: "30",
    ...over,
  });
};

describe("indexer store", () => {
  beforeAll(async () => {
    await baseSettings();
    await clearAll();
  });

  beforeEach(async () => {
    await baseSettings();
    await clearAll();
  });

  test("records results and returns them on exact query", async () => {
    await recordResults("cats", TYPE, [mk(1), mk(2)]);
    await flushQueue();
    const out = await queryIndex("cats", TYPE);
    expect(out.length).toBe(2);
    expect(out.map((r) => r.url).sort()).toEqual([
      "https://example.com/page-1",
      "https://example.com/page-2",
    ]);
    expect(out[0].source).toBe("Degoog");
  });

  test("normalizes the query (case/whitespace)", async () => {
    await recordResults("  Hello   World ", TYPE, [mk(1)]);
    await flushQueue();
    const out = await queryIndex("hello world", TYPE);
    expect(out.length).toBe(1);
  });

  test("caps stored results to maxPerSearch", async () => {
    await baseSettings({ degoogIndexerMaxPerSearch: "2" });
    await recordResults("dogs", TYPE, [mk(1), mk(2), mk(3), mk(4), mk(5)]);
    await flushQueue();
    const out = await queryIndex("dogs", TYPE);
    expect(out.length).toBe(2);
  });

  test("applies record-time domain blocklist", async () => {
    await baseSettings({ degoogIndexerDomainBlocklist: "blocked.com" });
    await recordResults("mixed", TYPE, [
      mk(1, "good.com"),
      mk(2, "blocked.com"),
    ]);
    await flushQueue();
    const out = await queryIndex("mixed", TYPE);
    expect(out.length).toBe(1);
    expect(out[0].url).toContain("good.com");
  });

  test("the compress switch shows in the stats right away, even when the counts are cached", async () => {
    await getStats();
    await setInstanceSettings({ degoogIndexerCompressed: "false" });
    expect((await getStats()).isCompressed).toBe(false);
    await setInstanceSettings({ degoogIndexerCompressed: "true" });
    expect((await getStats()).isCompressed).toBe(true);
  });

  test("prune removes orphan urls when hit cap exceeded", async () => {
    await baseSettings({ degoogIndexerMaxHits: "1" });
    await recordResults("kittens", TYPE, [mk(1), mk(2)]);
    await flushQueue();
    await prunePass();
    wipeStatsCache();
    const stats = await getStats();
    expect(stats.totalHits).toBe(1);
    expect(stats.totalUrls).toBe(1);
  });

  test("deleteHits removes the hit and orphaned url", async () => {
    await recordResults("solo", TYPE, [mk(1)]);
    await flushQueue();
    const rows = await listHits({ limit: 10, offset: 0 });
    expect(rows.length).toBe(1);
    const deleted = await deleteHits([{ id: rows[0].id, engine_type: rows[0].engine_type }]);
    expect(deleted).toBe(1);
    wipeStatsCache();
    const stats = await getStats();
    expect(stats.totalHits).toBe(0);
    expect(stats.totalUrls).toBe(0);
  });

  test("listHits/countHits support search and pagination", async () => {
    await recordResults("alpha query", TYPE, [mk(1, "alpha.com")]);
    await recordResults("beta query", TYPE, [mk(2, "beta.com")]);
    await recordResults("gamma other", TYPE, [mk(3, "gamma.com")]);
    await flushQueue();

    expect(await countHits()).toBe(3);
    expect(await countHits("query")).toBe(2);
    expect(await countHits("alpha.com")).toBe(1);

    const firstPage = await listHits({ limit: 2, offset: 0 });
    const secondPage = await listHits({ limit: 2, offset: 2 });
    expect(firstPage.length).toBe(2);
    expect(secondPage.length).toBe(1);
  });

  test("ranks by average position, not a single fluke placement", async () => {
    const steady = mk(1, "steady.test");
    const fluke = mk(2, "fluke.test");
    await recordResults("rank", TYPE, targetAt(steady, 5));
    await recordResults("rank", TYPE, targetAt(steady, 5));
    await recordResults("rank", TYPE, targetAt(fluke, 0));
    await recordResults("rank", TYPE, targetAt(fluke, 20));
    await flushQueue();

    const urls = (await queryIndex("rank", TYPE, 100)).map((r) => r.url);
    const steadyIdx = orderOf(urls, "steady.test");
    const flukeIdx = orderOf(urls, "fluke.test");
    expect(steadyIdx).toBeGreaterThanOrEqual(0);
    expect(flukeIdx).toBeGreaterThanOrEqual(0);
    expect(steadyIdx).toBeLessThan(flukeIdx);
  });

  test("tags hits with the active filters and backfills retroactively", async () => {
    const u = mk(1, "tagme.test");
    await recordResults("tagq", TYPE, [u], null);
    await flushQueue();
    expect(readHit(TYPE, "tagme.test")?.filters_json).toBeNull();

    await recordResults("tagq", TYPE, [u], JSON.stringify({ lang: "fr" }));
    await flushQueue();
    expect(JSON.parse(readHit(TYPE, "tagme.test")!.filters_json!)).toEqual({
      lang: "fr",
    });

    await recordResults("tagq", TYPE, [u], null);
    await flushQueue();
    expect(JSON.parse(readHit(TYPE, "tagme.test")!.filters_json!)).toEqual({
      lang: "fr",
    });
  });

  test("unions the source engines that produced a url", async () => {
    await recordResults("srcq", TYPE, [{ ...mk(1, "multi.test"), source: "Alpha" }]);
    await flushQueue();
    await recordResults("srcq", TYPE, [{ ...mk(1, "multi.test"), source: "Beta" }]);
    await flushQueue();

    const sources = JSON.parse(readHit(TYPE, "multi.test")!.sources_json!) as string[];
    expect(sources.sort()).toEqual(["Alpha", "Beta"]);
  });

  test("results of a later page never count as top results", async () => {
    await recordResults("deep", TYPE, [mk(1, "first.test"), mk(2, "second.test")]);
    await recordResults("deep", TYPE, [mk(3, "later.test")], null, 2);
    await flushQueue();
    expect((await queryIndex("deep", TYPE)).map((r) => new URL(r.url).host)).toEqual([
      "first.test",
      "second.test",
      "later.test",
    ]);
  });

  test("pages joined skip nothing and repeat nothing", async () => {
    await baseSettings({ degoogIndexerFuzzyEnabled: "true", degoogIndexerFuzzyMinTermRatio: "0" });
    await recordResults("snippet", TYPE, [mk(1), mk(2), mk(3)]);
    await recordResults("other", TYPE, Array.from({ length: 12 }, (_, i) => mk(i + 10)));
    await flushQueue();
    const pages = await Promise.all([1, 2, 3, 4].map((p) => queryIndex("snippet", TYPE, 5, p)));
    const urls = pages.flat().map((r) => r.url);
    expect(pages.map((p) => p.length)).toEqual([5, 5, 5, 0]);
    expect(new Set(urls).size).toBe(15);
  });

  test("a time filter only lets dated results from that window through", async () => {
    const day = (back: number): string =>
      new Date(Date.now() - back * 86_400_000).toISOString().slice(0, 10);
    await recordResults("news", TYPE, [
      { ...mk(1, "fresh.test"), publishedAt: day(0) },
      { ...mk(2, "old.test"), publishedAt: day(40) },
      mk(3, "undated.test"),
    ]);
    await flushQueue();
    const hosts = async (range: ReturnType<typeof dateRangeOf>): Promise<string[]> =>
      (await queryIndex("news", TYPE, undefined, 1, range)).map((r) => new URL(r.url).host);
    expect(await hosts(dateRangeOf("any"))).toHaveLength(3);
    expect(await hosts(dateRangeOf("day"))).toEqual(["fresh.test"]);
    expect(await hosts(dateRangeOf("year"))).toEqual(["fresh.test", "old.test"]);
    expect(await hosts(dateRangeOf("custom", day(50), day(30)))).toEqual(["old.test"]);
    expect(await hosts(dateRangeOf("hour"))).toEqual([]);
  });
});
