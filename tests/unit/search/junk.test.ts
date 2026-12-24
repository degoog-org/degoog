import { describe, expect, test } from "bun:test";
import { markLikelyJunk } from "../../../src/server/search/junk";
import { DEGOOG_ENGINE_NAME, type ScoredResult } from "../../../src/shared/search-types";

const QUERY = "how to recycle an old camera battery";

const SNIPPET = "Lorem ipsum dolor sit amet, consectetur adipiscing elit.";

const page = (source: string, titles: string[], snippet = SNIPPET): ScoredResult[] =>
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

const besideGood = (titles: string[], snippet?: string): ScoredResult[] => [
  ...page("Alpha", titles, snippet),
  ...page("Beta", ON_TOPIC),
];

const junkTitles = (results: ScoredResult[], query = QUERY, type = "web"): string[] =>
  markLikelyJunk(results, { query, type, hasImage: false })
    .filter((r) => r.junk)
    .map((r) => r.title);

describe("markLikelyJunk", () => {
  test("marks a page that only ever matches one word of the query", () => {
    expect(junkTitles(besideGood(OFF_TOPIC))).toEqual(OFF_TOPIC);
  });

  test("keeps the results on a bad page that do have one of the missing words", () => {
    const more = ["Recycled news", "Recycling week", "Recycle bins"];
    const results = besideGood([...OFF_TOPIC, ...more, "Recycle with a battery"]);
    expect(junkTitles(results)).toEqual([...OFF_TOPIC, ...more]);
  });

  test("leaves a good page alone, plurals and other word endings included", () => {
    expect(junkTitles(page("Alpha", ON_TOPIC))).toEqual([]);
  });

  test("marks nothing when no second engine has results to compare with", () => {
    const alone = page("Alpha", OFF_TOPIC);
    const index = page(DEGOOG_ENGINE_NAME, ON_TOPIC);
    expect(junkTitles(alone)).toEqual([]);
    expect(junkTitles([...alone, ...page("Beta", ON_TOPIC.slice(0, 2))])).toEqual([]);
    expect(junkTitles([...alone, ...index])).toEqual([]);
  });

  test("trusts a result another engine found too, but not one only the index remembers", () => {
    const results = besideGood(OFF_TOPIC);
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

  test("leaves good results alone when the query is misspelled", () => {
    const vitamin = ["Vitamin D in children", "Low vitamin D", "Vitamin D signs", "Vitamin D", "Vitamin D facts"];
    const query = "vitamin defficiency simptoms todlers";
    expect(junkTitles(page("Alpha", vitamin), query)).toEqual([]);
  });

  test("leaves good results alone when they use other words for the same thing", () => {
    const tap = [
      "How to fix a dripping kitchen tap",
      "Dripping tap in the kitchen",
      "Dripping tap guide",
      "Fix a dripping tap",
      "Kitchen tap dripping again",
      "Dripping mixer tap",
    ];
    const faucet = [
      "Repair a dripping kitchen faucet",
      "Dripping faucet repair",
      "Kitchen faucet repair",
      "Faucet repair cost",
      "Repair dripping faucets",
    ];
    expect(
      junkTitles([...page("Alpha", tap), ...page("Beta", faucet)], "repair dripping kitchen faucet"),
    ).toEqual([]);
  });

  test("marks a page about a filler word of the query, such as best", () => {
    const best = [
      "BEST | English meaning",
      "Best definition",
      "Best Shop, online store",
      "Best synonyms and antonyms",
      "best - free dictionary",
      "Best, a family name",
    ];
    const hikes = ["Lake district hiking", "Hiking trails", "Trails by the lake", "District walks", "Best lake trails"];
    const beside = (titles: string[]): ScoredResult[] => [
      ...page("Alpha", titles),
      ...page("Beta", hikes),
    ];
    const query = "best hiking trails lake district";
    const walks = ["Best lake walks", "Best trails", "Best lake views", "Best trail maps", "Best lake towns"];
    expect(junkTitles(beside(walks), query)).toEqual([]);
    expect(junkTitles(beside(best), query)).toEqual(best);
    expect(junkTitles(beside(best.map((t) => t.replace(/best/i, "Good"))), query)).toEqual([]);
  });

  test.each([
    [
      "best mecanical kebord swiches",
      ["The best keyboards", "Best keyboard for you", "Best quiet keyboards", "Best keyboard kits", "Our best keyboards"],
    ],
    [
      "how to mend leeky spigot",
      ["How to fix a tap", "How to stop a dripping tap", "How to repair any tap", "How to change a tap", "How to fit a tap"],
    ],
    [
      "what is paediatric hypovitaminosis rickets",
      ["What is a vitamin?", "What is vitamin D", "What is low vitamin D", "What is a vitamin test", "What is vitamin K"],
    ],
  ])("leaves a page alone that is about one other thing: %s", (query, titles) => {
    const literal = Array.from({ length: 5 }, (_u, i) => `${query} ${i}`);
    expect(junkTitles([...page("Alpha", titles), ...page("Beta", literal)], query)).toEqual([]);
  });

  test("marks a page where half the results match a second word by chance", () => {
    const electric = [
      "Electricity",
      "Electric meaning, as in an electric car",
      "Electric cars for sale",
      "Electricity and gas tariffs",
      "Electric car reviews",
      "Electricity for schools",
    ];
    const good = ["Electric car battery recycling", "Battery recycling", "Recycling car batteries", "Recycle a battery", "Battery recycling plant"];
    expect(
      junkTitles([...page("Alpha", electric), ...page("Beta", good)], "electric car battery recycling"),
    ).toEqual(electric);
  });

  test("does not judge a page of bare titles", () => {
    const titles = [
      "Jellyfin keeps buffering",
      "Jellyfin and quicksync",
      "Jellyfin playback is choppy",
      "Jellyfin on a NAS",
      "Jellyfin update is out",
    ];
    const web = ["Jellyfin hardware acceleration", "Transcoding stutter", "Hardware transcoding", "Jellyfin stutter", "Jellyfin acceleration"];
    const beside = (snippet: string): ScoredResult[] => [
      ...page("Alpha", titles, snippet),
      ...page("Beta", web),
    ];
    const query = "jellyfin transcoding stutter hardware acceleration";
    expect(junkTitles(beside(""), query)).toEqual([]);
    expect(junkTitles(beside(SNIPPET), query)).toEqual(titles);
  });

  test.each(["web", "images", "news"])("clears a mark an engine sends itself on %s", (type) => {
    const claimed = page("Alpha", ["One", "Two"]).map((r) => ({ ...r, junk: true }));
    const marked = markLikelyJunk(claimed, { query: "one", type, hasImage: false });
    expect(marked.some((r) => "junk" in r)).toBe(false);
  });

  test.each([
    ["two words", "recycle batteries"],
    ["quotes", 'recycle "camera battery" old'],
    ["a site operator", "recycle old camera battery site:alpha.test"],
    ["an excluded word", "recycle camera battery laptop -phone"],
    ["a language without spaces", "recycle 電池 リサイクル カメラ"],
    ["a pasted paragraph", "recycle bakery comet dragon ember falcon garden harbor island jungle kettle"],
    ["names and numbers", "recycle 90210 2026 x100v"],
  ])("does not judge a query with %s", (_label, query) => {
    expect(junkTitles(besideGood(OFF_TOPIC), query)).toEqual([]);
  });

  test("does not judge a handful of results, other types or an image search", () => {
    const results = besideGood(OFF_TOPIC);
    expect(junkTitles(results.slice(2))).toEqual([]);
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
