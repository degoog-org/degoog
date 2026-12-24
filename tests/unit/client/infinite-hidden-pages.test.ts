import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import type { ScoredResult } from "../../../src/shared/search-types";
import { state } from "../../../src/client/state";
import { installClientEnv } from "../../helpers/client-env";
import { FakeElement, installFakeDom } from "../../helpers/fake-dom";

const TEMPLATE = '<div class="result-item"><a class="result-title">{{ title }}</a></div>';
const RUNAWAY = 8;

const globals = globalThis as unknown as Record<string, unknown>;
const saved = { fetch: globals.fetch, IntersectionObserver: globals.IntersectionObserver, history: globals.history };

let restoreEnv: () => void;
let restoreDom: () => void;
let infinite: typeof import("../../../src/client/modules/renderer/infinite-scroll/infinite-scroll");
let renderer: typeof import("../../../src/client/modules/renderer/render");
let retry: typeof import("../../../src/client/utils/search/actions/search-actions-retry");
let main: FakeElement;
let list: FakeElement;
let armed: object | null = null;
let asked: number[] = [];
let answer: (page: number) => ScoredResult[];

class AlwaysInView {
  constructor(private readonly notify: (entries: object[]) => void) {}
  observe(): void {
    armed = this.notify;
    setTimeout(() => {
      if (armed === this.notify) this.notify([{ isIntersecting: true, intersectionRatio: 1 }]);
    }, 0);
  }
  unobserve(): void {}
  disconnect(): void {
    if (armed === this.notify) armed = null;
  }
}

const result = (name: string, junk = false): ScoredResult => ({
  title: name,
  url: `https://example.com/${name}`,
  snippet: "",
  source: "Beta",
  sources: ["Beta"],
  score: 1,
  ...(junk ? { junk: true } : {}),
});

const _stream = (results: ScoredResult[]): Response => {
  const timing = { name: "Beta", time: 1, resultCount: results.length };
  const events = { "engine-result": { engine: "Beta", timing, results }, done: { totalTime: 1, engineTimings: [timing], relatedSearches: [] } };
  return new Response(
    Object.entries(events).map(([name, data]) => `event: ${name}\ndata: ${JSON.stringify(data)}\n\n`).join(""),
  );
};

const titles = (): string[] => list.querySelectorAll("a.result-title").map((a) => a.textContent);
const button = (label: string): FakeElement | undefined =>
  main.querySelectorAll("button").find((b) => b.textContent.includes(label));
const settle = (): Promise<void> => new Promise((resolve) => setTimeout(resolve, 80));

const start = (first: ScoredResult[]): void => {
  state.currentResults = first;
  state.currentData = { results: first, query: "x", totalTime: 1, type: "web", engineTimings: [], relatedSearches: [] };
  renderer.renderResults(first, { paginate: false });
  infinite.setupInfinite("web");
};

beforeAll(async () => {
  restoreEnv = installClientEnv({
    t: (key) => (key.includes("junk-more") ? "{more} {show}" : key.includes("junk-hidden") ? "{show}" : key),
  });
  restoreDom = installFakeDom();
  Object.assign(FakeElement.prototype, { style: { setProperty: () => {} } });
  Object.assign(document, {
    documentElement: { lang: "en" },
    querySelector: () => null,
    querySelectorAll: (selector: string) =>
      selector.startsWith("template") ? [{ innerHTML: TEMPLATE }] : [],
    getElementById: (id: string) =>
      id === "results-list" ? list : id === "results-layout" ? new FakeElement("div") : null,
  });
  Object.assign(window, { location: { search: "", pathname: "/search", origin: "http://localhost" }, history: {} });
  globals.IntersectionObserver = AlwaysInView;
  globals.history = { replaceState: () => {}, pushState: () => {} };
  globals.fetch = async (input: unknown, init?: { body?: string }): Promise<Response> => {
    const url = String(input);
    if (url.includes("/api/settings/streaming")) return Response.json({ enabled: false, infiniteScroll: true });
    if (url.includes("/api/search/retry"))
      return Response.json({ results: [result("junk-1", true), result("good")], engineTimings: [], timing: { name: "Beta", time: 1, resultCount: 2 } });
    if (!/\/api\/(search|command)(\/stream)?($|\?)/.test(url)) return Response.json({ engines: [], defaults: {} });
    const page = Number(init?.body ? JSON.parse(init.body).page : new URL(url, "http://localhost").searchParams.get("page"));
    asked.push(page);
    const results = page > RUNAWAY ? [] : answer(page);
    return url.includes("/stream") ? _stream(results) : Response.json({ results, engineTimings: [] });
  };
  const { fetchStreamingConfig } = await import("../../../src/client/utils/search/streaming/streaming-config");
  await fetchStreamingConfig();
  infinite = await import("../../../src/client/modules/renderer/infinite-scroll/infinite-scroll");
  renderer = await import("../../../src/client/modules/renderer/render");
  retry = await import("../../../src/client/utils/search/actions/search-actions-retry");
});

beforeEach(() => {
  main = new FakeElement("div");
  list = new FakeElement("div");
  main.appendChild(list);
  asked = [];
  answer = (page) => [result(`junk-${page}`, true)];
  state.searchSeq += 1;
  state.currentType = "web";
  state.currentQuery = "x";
  state.currentBangQuery = "!beta x";
  state.currentPage = 1;
  state.lastPage = null;
  state.hideJunkResults = true;
});

afterEach(() => infinite.teardownInfinite());

afterAll(() => {
  state.hideJunkResults = false;
  state.junkShownSeq = null;
  state.currentBangQuery = "";
  state.currentResults = [];
  state.currentData = null;
  Reflect.deleteProperty(FakeElement.prototype, "style");
  Object.assign(globals, saved);
  restoreDom();
  restoreEnv();
});

describe("infinite scroll over pages with nothing to show", () => {
  test("stops after two pages in a row and loads more only on request", async () => {
    start([result("good")]);
    await settle();
    expect(asked).toEqual([2, 3]);

    button("load-more")?.dispatch("click");
    await settle();
    expect(asked).toEqual([2, 3, 4, 5]);
    expect(titles()).toEqual(["good"]);
  });

  test("showing the hidden results brings them all back and scrolls on", async () => {
    start([result("good")]);
    await settle();
    answer = () => [];
    button("junk-show")?.dispatch("click");
    await settle();
    expect(titles()).toEqual(["good", "junk-2", "junk-3"]);
    expect(asked).toEqual([2, 3, 4]);
    expect(button("load-more")).toBeUndefined();
  });

  test("a page with something to show starts the count again", async () => {
    answer = (page) => [result(`row-${page}`, page !== 3)];
    start([result("good")]);
    await settle();
    expect(asked).toEqual([2, 3, 4, 5]);
    expect(titles()).toEqual(["good", "row-3"]);
  });

  test("pages that only repeat known results never stop normal scrolling", async () => {
    state.hideJunkResults = false;
    state.currentBangQuery = "";
    answer = (page) => [result(page < 5 ? "good" : `new-${page}`)];
    start([result("good")]);
    await settle();
    expect(asked.slice(0, 5)).toEqual([2, 3, 4, 5, 6]);
    expect(titles().slice(0, 3)).toEqual(["good", "new-5", "new-6"]);
  });

  test("repeats after a hidden page count as nothing to show", async () => {
    state.currentBangQuery = "";
    answer = () => [result("good"), result("junk", true)];
    start([result("good")]);
    await settle();
    expect(asked).toEqual([2, 3]);
    button("load-more")?.dispatch("click");
    await settle();
    expect(asked).toEqual([2, 3, 4, 5]);
    expect(button("junk-show")).toBeDefined();
  });

  test("a retry that finds the first visible result switches infinite scroll on", async () => {
    start([result("junk-1", true)]);
    await settle();
    expect(asked).toEqual([]);
    await retry.retryEngine("Beta");
    expect(titles()).toEqual(["good"]);
    expect(armed).not.toBeNull();
  });
});
