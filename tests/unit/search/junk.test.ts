import { describe, expect, test } from "bun:test";
import { markLikelyJunk } from "../../../src/server/search/junk";
import { DEGOOG_ENGINE_NAME, type ScoredResult } from "../../../src/shared/search-types";

const QUERY = "how to recycle an old camera battery";

const page = (source: string, titles: string[], snippet = ""): ScoredResult[] =>
  titles.map((title, i) => ({
    title,
    url: `https://${source.toLowerCase()}.test/${i}`,
    snippet,
    source,
    sources: [source],
    score: 10 - i,
  }));

const OFF_TOPIC = [
  "Recycle Today",
  "What can I recycle? A local guide",
  "City Recycles",
  "Recycling centres near you",
  "Recycling locator",
  "Household recycling collections",
];

const ON_TOPIC = [
  "How to recycle camera batteries",
  "Where to take an old camera battery",
  "Recycling batteries from cameras",
  "Camera battery disposal",
  "Battery recycling points",
];

const junkTitles = (results: ScoredResult[], query = QUERY, type = "web"): string[] =>
  markLikelyJunk(results, { query, type, hasImage: false })
    .filter((r) => r.junk)
    .map((r) => r.title);

describe("markLikelyJunk", () => {
  test("marks a page that only ever matches one word of the query", () => {
    expect(junkTitles(page("Alpha", OFF_TOPIC))).toEqual(OFF_TOPIC);
  });

  test("keeps the results on a bad page that do have one of the missing words", () => {
    const results = page("Alpha", [...OFF_TOPIC, "Recycle anything with a battery"]);
    expect(junkTitles(results)).toEqual(OFF_TOPIC);
  });

  test("leaves a good page alone, plurals and other word endings included", () => {
    expect(junkTitles(page("Alpha", ON_TOPIC))).toEqual([]);
  });

  test("judges each engine by its own page", () => {
    const results = [...page("Alpha", OFF_TOPIC), ...page("Beta", ON_TOPIC)];
    expect(junkTitles(results)).toEqual(OFF_TOPIC);
  });

  test("trusts a result another engine found too, but not one only the index remembers", () => {
    const results = page("Alpha", OFF_TOPIC);
    results[0].sources = ["Alpha", "Beta"];
    results[1].sources = [DEGOOG_ENGINE_NAME, "Alpha"];
    expect(junkTitles(results)).toEqual(OFF_TOPIC.slice(1));
  });

  test("does not blame one engine for words no engine can find", () => {
    const results = [...page("Alpha", OFF_TOPIC), ...page("Beta", OFF_TOPIC)];
    expect(junkTitles(results)).toEqual([]);
  });

  test("leaves english answers to a query in another language alone", () => {
    const english = [
      "How to sort a list in Python",
      "Python lists and how to order them",
      "Sorting with Python for you",
      "How to use sorted in Python",
      "Python sort and the key argument",
    ];
    const german = [
      "Python Liste absteigend sortieren",
      "Listen in Python sortieren",
      "Absteigend sortieren mit Python",
      "Python sortieren leicht gemacht",
      "Werte absteigend sortieren",
    ];
    expect(
      junkTitles(
        [...page("Alpha", english), ...page("Beta", german)],
        "python sortieren absteigend",
      ),
    ).toEqual([]);
  });

  test("leaves a page alone when most results match more than one word", () => {
    const lists = ["Sort a list", "List order", "Lists explained", "List methods", "Tutorial"];
    expect(
      junkTitles(page("Alpha", lists.map((t) => `Python: ${t}`)), "python liste sortieren absteigend"),
    ).toEqual([]);
  });

  test.each([
    ["two words", "recycle battery"],
    ["quotes", 'recycle "camera battery" old'],
    ["a site operator", "recycle old camera battery site:alpha.test"],
    ["an excluded word", "recycle camera battery laptop -phone"],
    ["a language without spaces", "recycle 電池 リサイクル カメラ"],
    ["a pasted paragraph", "recycle bakery comet dragon ember falcon garden harbor island jungle kettle"],
    ["names and numbers", "recycle 90210 2026 x100v"],
  ])("does not judge a query with %s", (_label, query) => {
    expect(junkTitles(page("Alpha", OFF_TOPIC), query)).toEqual([]);
  });

  test("does not judge a handful of results, other types or an image search", () => {
    const results = page("Alpha", OFF_TOPIC);
    expect(junkTitles(results.slice(0, 4))).toEqual([]);
    expect(junkTitles(results, QUERY, "images")).toEqual([]);
    expect(
      markLikelyJunk(results, { query: QUERY, type: "web", hasImage: true }).some((r) => r.junk),
    ).toBe(false);
  });

  test("changes nothing but the mark", () => {
    const results = [...page("Alpha", OFF_TOPIC), ...page("Beta", ON_TOPIC)];
    const before = structuredClone(results);
    const marked = markLikelyJunk(results, { query: QUERY, type: "web", hasImage: false });
    expect(marked.map(({ junk: _junk, ...r }) => r)).toEqual(before);
    expect(results).toEqual(before);
  });

  test("a huge snippet and a 2000 character query stay cheap", () => {
    const huge = page("Alpha", [...OFF_TOPIC, "Recycle this"], "x".repeat(5_000_000));
    const many = Array.from({ length: 70 }, () => huge).flat();
    const start = performance.now();
    junkTitles(many, `${"a -".repeat(660)} recycle`);
    junkTitles(many, `recycle ${"b".repeat(990)} ${"c".repeat(990)}`);
    expect(performance.now() - start).toBeLessThan(500);
  });
});
