import { afterAll, afterEach, beforeAll, describe, expect, mock, test } from "bun:test";
import type {
  EngineTiming,
  ScoredResult,
  SearchResponse,
} from "../../../src/shared/search-types";
import { state } from "../../../src/client/state";
import {
  aggregatePageTimings,
  completePageTimings,
  recordPageTimings,
} from "../../../src/client/utils/search/engine-stats/page-timings";
import { installClientEnv } from "../../helpers/client-env";

const savedFetch = globalThis.fetch;
const savedDocument = (globalThis as { document?: unknown }).document;

const ENGINES_MOD = "../../../src/client/utils/search/engines";
const IMG_FILTERS_MOD = "../../../src/client/modules/filters/image-filters";
const RENDER_MOD = "../../../src/client/modules/renderer/render";
const SIDEBAR_MOD = "../../../src/client/modules/renderer/sidebar/render-sidebar";
const PERFORM_MOD = "../../../src/client/utils/search/actions/search-actions-perform";

let restoreEnv: () => void;
let retryEngine: (engine: string, page?: number) => Promise<void>;
let renderedResults: ScoredResult[][] = [];
let renderedTimings: EngineTiming[][] = [];
let enginesReal: Record<string, unknown>;
let imgFiltersReal: Record<string, unknown>;
let renderReal: Record<string, unknown>;
let sidebarReal: Record<string, unknown>;
let performReal: Record<string, unknown>;

const image = (url: string): ScoredResult => ({
  title: url,
  url,
  snippet: "",
  source: "Beta",
  sources: ["Beta"],
  score: 1,
});

const pageOneRetryTiming: EngineTiming = {
  name: "Beta",
  id: "beta",
  time: 30,
  resultCount: 3,
  status: "ok",
};

const retryResponse = (): SearchResponse & { timing: EngineTiming } =>
  ({
    results: [image("https://example.com/2"), image("https://example.com/shared")],
    query: "cats",
    totalTime: 6,
    type: "images",
    engineTimings: [pageOneRetryTiming],
    timing: pageOneRetryTiming,
    relatedSearches: [],
  }) as SearchResponse & { timing: EngineTiming };

beforeAll(async () => {
  restoreEnv = installClientEnv();
  Object.assign(globalThis, {
    document: {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
    },
  });
  enginesReal = { ...(await import(ENGINES_MOD)) };
  imgFiltersReal = { ...(await import(IMG_FILTERS_MOD)) };
  renderReal = { ...(await import(RENDER_MOD)) };
  sidebarReal = { ...(await import(SIDEBAR_MOD)) };
  performReal = { ...(await import(PERFORM_MOD)) };

  mock.module(ENGINES_MOD, () => ({ ...enginesReal, getEngines: async () => ({}) }));
  mock.module(IMG_FILTERS_MOD, () => ({
    ...imgFiltersReal,
    renderImgEngines: (timings: EngineTiming[]) => renderedTimings.push(timings),
  }));
  mock.module(RENDER_MOD, () => ({
    ...renderReal,
    renderResults: (results: ScoredResult[]) => renderedResults.push(results),
  }));
  mock.module(SIDEBAR_MOD, () => ({ ...sidebarReal, renderSidebar: () => {} }));
  mock.module(PERFORM_MOD, () => ({ ...performReal, performSearch: async () => {} }));

  ({ retryEngine } = await import(
    "../../../src/client/utils/search/actions/search-actions-retry"
  ));
});

afterEach(() => {
  globalThis.fetch = savedFetch;
  renderedResults = [];
  renderedTimings = [];
});

afterAll(() => {
  mock.module(ENGINES_MOD, () => enginesReal);
  mock.module(IMG_FILTERS_MOD, () => imgFiltersReal);
  mock.module(RENDER_MOD, () => renderReal);
  mock.module(SIDEBAR_MOD, () => sidebarReal);
  mock.module(PERFORM_MOD, () => performReal);
  globalThis.fetch = savedFetch;
  (globalThis as { document?: unknown }).document = savedDocument;
  restoreEnv();
});

describe("retryEngine on image pages", () => {
  test("replaces one page and keeps the other pages and engines", async () => {
    const seq = 43801;
    state.currentQuery = "cats";
    state.currentType = "images";
    state.searchSeq = seq;
    state.currentPage = 1;
    state.postMethodEnabled = false;
    state.currentResults = [
      image("https://example.com/1"),
      image("https://example.com/shared"),
    ];

    recordPageTimings(seq, 1, [
      {
        name: "Beta",
        id: "beta",
        time: 10,
        resultCount: 3,
        status: "error",
        errorReason: "upstream",
        httpStatus: 502,
      },
      { name: "Gamma", id: "gamma", time: 5, resultCount: 2, status: "ok" },
    ]);
    recordPageTimings(seq, 2, [
      { name: "Beta", id: "beta", time: 20, resultCount: 4, status: "ok" },
      { name: "Gamma", id: "gamma", time: 6, resultCount: 1, status: "ok" },
    ]);

    state.currentData = {
      results: state.currentResults,
      query: "cats",
      totalTime: 4,
      type: "images",
      engineTimings: aggregatePageTimings(seq),
      relatedSearches: [],
    };

    globalThis.fetch = (async () =>
      new Response(JSON.stringify(retryResponse()), {
        headers: { "Content-Type": "application/json" },
      })) as unknown as typeof fetch;

    await retryEngine("Beta", 1);

    expect(state.currentResults).toHaveLength(3);
    expect(state.currentResults.map((r) => r.url)).toEqual([
      "https://example.com/1",
      "https://example.com/shared",
      "https://example.com/2",
    ]);

    const beta = state.currentData?.engineTimings.find((t) => t.id === "beta");
    const gamma = state.currentData?.engineTimings.find((t) => t.id === "gamma");
    expect(beta?.time).toBe(50);
    expect(beta?.resultCount).toBe(7);
    expect(beta?.status).toBe("ok");
    expect(beta?.errorReason).toBeUndefined();
    expect(beta?.httpStatus).toBeUndefined();
    expect(gamma?.time).toBe(11);
    expect(gamma?.resultCount).toBe(3);

    expect(renderedResults.at(-1)).toHaveLength(3);
    expect(
      renderedTimings.at(-1)?.find((t) => t.id === "beta")?.resultCount,
    ).toBe(7);
  });

  test("does not seed page timings from a previous search", async () => {
    const previousSeq = 43802;
    const seq = 43803;
    state.currentQuery = "cats";
    state.currentType = "images";
    state.searchSeq = seq;
    state.currentPage = 1;
    state.postMethodEnabled = false;
    state.currentResults = [image("https://example.com/shared")];
    state.currentData = {
      results: state.currentResults,
      query: "cats",
      totalTime: 4,
      type: "images",
      engineTimings: [
        { name: "Gamma", id: "gamma", time: 5, resultCount: 3, status: "ok" },
      ],
      relatedSearches: [],
    };
    state.currentDataSeq = previousSeq;

    globalThis.fetch = (async () =>
      new Response(JSON.stringify(retryResponse()), {
        headers: { "Content-Type": "application/json" },
      })) as unknown as typeof fetch;

    await retryEngine("Beta", 1);

    expect(
      state.currentData?.engineTimings.find((t) => t.id === "gamma"),
    ).toBeUndefined();

    state.currentData = {
      results: state.currentResults,
      query: "cats",
      totalTime: 4,
      type: "images",
      engineTimings: [
        { name: "Gamma", id: "gamma", time: 6, resultCount: 5, status: "ok" },
      ],
      relatedSearches: [],
    };
    state.currentDataSeq = seq;
    recordPageTimings(seq, 1, state.currentData.engineTimings);

    await retryEngine("Beta", 1);

    const gamma = state.currentData?.engineTimings.find((t) => t.id === "gamma");
    expect(gamma?.resultCount).toBe(5);
  });

  test("keeps pages recorded before the stream finishes", () => {
    const seq = 43804;
    recordPageTimings(seq, 2, [
      { name: "Beta", id: "beta", time: 20, resultCount: 4, status: "ok" },
    ]);
    const timings = completePageTimings(seq, 1, [
      { name: "Beta", id: "beta", time: 10, resultCount: 3, status: "ok" },
    ]);

    const beta = timings.find((t) => t.id === "beta");
    expect(beta?.time).toBe(30);
    expect(beta?.resultCount).toBe(7);
    const stored = aggregatePageTimings(seq).find((t) => t.id === "beta");
    expect(stored?.resultCount).toBe(7);
  });
});
