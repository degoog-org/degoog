import { afterAll, afterEach, beforeAll, describe, expect, test } from "bun:test";
import type {
  EngineTiming,
  ScoredResult,
  SearchResponse,
} from "../../../src/shared/search-types";
import { state } from "../../../src/client/state";
import { installClientEnv } from "../../helpers/client-env";

const savedFetch = globalThis.fetch;
const savedDocument = (globalThis as { document?: unknown }).document;

let restoreEnv: () => void;
let loadMoreMedia: (type: string) => Promise<void>;
let registerMediaTimings: (fn: (timings: EngineTiming[]) => void) => void;

const image = (url: string): ScoredResult => ({
  title: url,
  url,
  snippet: "",
  source: "Alpha",
  sources: ["Alpha"],
  score: 1,
});

const pageResponse = (): SearchResponse => ({
  results: [image("https://example.com/1/"), image("https://example.com/2")],
  query: "cats",
  totalTime: 5,
  type: "images",
  engineTimings: [
    { name: "Alpha", id: "alpha-engine", time: 20, resultCount: 4, status: "ok" },
  ],
  relatedSearches: [],
});

beforeAll(async () => {
  restoreEnv = installClientEnv();
  Object.assign(globalThis, {
    document: {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
    },
  });
  await import("../../../src/client/modules/filters/image-filters");
  ({ loadMoreMedia, registerMediaTimings } = await import(
    "../../../src/client/modules/media/media-scroll"
  ));
});

afterEach(() => {
  globalThis.fetch = savedFetch;
});

afterAll(() => {
  globalThis.fetch = savedFetch;
  (globalThis as { document?: unknown }).document = savedDocument;
  restoreEnv();
});

describe("loadMoreMedia engine stats", () => {
  test("merges each fetched image page into the engine stats", async () => {
    state.currentQuery = "cats";
    state.currentType = "images";
    state.searchSeq = 1;
    state.imagePage = 1;
    state.imageLastPage = 10;
    state.currentResults = [image("https://example.com/1")];
    state.currentData = {
      results: state.currentResults,
      query: "cats",
      totalTime: 4,
      type: "images",
      engineTimings: [
        { name: "Alpha", id: "alpha-engine", time: 10, resultCount: 3, status: "ok" },
      ],
      relatedSearches: [],
    };

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      if (String(input).includes("/api/engines")) {
        return new Response(JSON.stringify({ engines: [], defaults: {} }), {
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify(pageResponse()), {
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const rendered: number[] = [];
    registerMediaTimings((timings) => rendered.push(timings[0]?.resultCount ?? 0));

    await loadMoreMedia("images");

    expect(rendered).toEqual([7]);
    expect(state.currentResults.map((r) => r.url)).toEqual([
      "https://example.com/1",
      "https://example.com/2",
    ]);
    expect(state.imagePage).toBe(2);
    expect(state.currentData?.engineTimings).toHaveLength(1);
    expect(state.currentData?.engineTimings[0].resultCount).toBe(7);
    expect(state.currentData?.engineTimings[0].time).toBe(30);
  });

  test("merges into an image command response that omits engine timings", async () => {
    state.currentQuery = "cats";
    state.currentType = "images";
    state.searchSeq = 2;
    state.imagePage = 1;
    state.imageLastPage = 10;
    state.currentResults = [image("https://example.com/1")];
    state.currentData = {
      results: state.currentResults,
      query: "cats",
      totalTime: 4,
      type: "images",
      relatedSearches: [],
    } as unknown as SearchResponse;

    globalThis.fetch = (async (input: RequestInfo | URL) => {
      if (String(input).includes("/api/engines")) {
        return new Response(JSON.stringify({ engines: [], defaults: {} }), {
          headers: { "Content-Type": "application/json" },
        });
      }
      return new Response(JSON.stringify(pageResponse()), {
        headers: { "Content-Type": "application/json" },
      });
    }) as typeof fetch;

    const rendered: number[] = [];
    registerMediaTimings((timings) => rendered.push(timings[0]?.resultCount ?? 0));

    await loadMoreMedia("images");

    expect(rendered).toEqual([4]);
    expect(state.imagePage).toBe(2);
    expect(state.currentData?.engineTimings).toHaveLength(1);
    expect(state.currentData?.engineTimings[0].resultCount).toBe(4);
    expect(state.currentData?.engineTimings[0].time).toBe(20);
  });
});
