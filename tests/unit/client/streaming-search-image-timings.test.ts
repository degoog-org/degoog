import { afterAll, afterEach, beforeAll, describe, expect, mock, spyOn, test } from "bun:test";
import type { EngineTiming } from "../../../src/shared/search-types";
import type { SearchEventSource } from "../../../src/client/utils/search/streaming/fetch-event-stream";
import { state } from "../../../src/client/state";
import { recordPageTimings } from "../../../src/client/utils/search/engine-stats/page-timings";
import { installClientEnv } from "../../helpers/client-env";

const savedDocument = (globalThis as { document?: unknown }).document;

const ENGINES_MOD = "../../../src/client/utils/search/engines";
const STREAM_REQUEST_MOD = "../../../src/client/utils/search/streaming/stream-request";
const STREAM_CONFIG_MOD = "../../../src/client/utils/search/streaming/streaming-config";
const RENDER_ACTIONS_MOD = "../../../src/client/utils/search/actions/search-actions-render";
const IMG_FILTERS_MOD = "../../../src/client/modules/filters/image-filters";
const MEDIA_SCROLL_MOD = "../../../src/client/modules/media/media-scroll";
const INFINITE_MOD = "../../../src/client/modules/renderer/infinite-scroll/infinite-scroll";
const SEARCH_IMAGE_MOD = "../../../src/client/modules/search-image/search-image";

let restoreEnv: () => void;
let performStreamingSearch: (
  query: string,
  type: string,
  onComplete: (q: string) => void,
  isInitialLoad?: boolean,
  restorePage?: number,
  opts?: { page?: number; progressive?: boolean },
) => Promise<void>;
let source: SearchEventSource & { fire: (type: string, data: unknown) => void };
let renderedTimings: EngineTiming[][] = [];
let failures: string[] = [];
let modules: Record<string, Record<string, unknown>>;

const pageTiming = (resultCount: number): EngineTiming => ({
  name: "Beta",
  id: "beta",
  time: 10,
  resultCount,
  status: "ok",
});

const fakeSource = (): SearchEventSource & { fire: (type: string, data: unknown) => void } => {
  const listeners = new Map<string, ((event: MessageEvent<string>) => void)[]>();
  return {
    addEventListener: (type: string, listener: (event: MessageEvent<string>) => void) => {
      listeners.set(type, [...(listeners.get(type) ?? []), listener]);
    },
    close: () => {},
    fire: (type: string, data: unknown): void => {
      for (const listener of listeners.get(type) ?? []) {
        listener(new MessageEvent(type, { data: JSON.stringify(data) }));
      }
    },
  } as SearchEventSource & { fire: (type: string, data: unknown) => void };
};

beforeAll(async () => {
  restoreEnv = installClientEnv();
  Object.assign(globalThis, {
    document: {
      getElementById: (id: string) => {
        if (id === "results-meta") return { textContent: "" };
        return null;
      },
      createElement: () => ({ firstElementChild: null }),
      querySelector: () => null,
      querySelectorAll: () => [],
    },
  });

  const names = [
    ENGINES_MOD,
    STREAM_REQUEST_MOD,
    STREAM_CONFIG_MOD,
    RENDER_ACTIONS_MOD,
    IMG_FILTERS_MOD,
    MEDIA_SCROLL_MOD,
    INFINITE_MOD,
    SEARCH_IMAGE_MOD,
  ];
  modules = {};
  for (const name of names) modules[name] = { ...(await import(name)) };

  mock.module(ENGINES_MOD, () => ({ ...modules[ENGINES_MOD], getEngines: async () => ({}) }));
  mock.module(STREAM_REQUEST_MOD, () => ({
    ...modules[STREAM_REQUEST_MOD],
    openSearchStream: () => source,
  }));
  mock.module(STREAM_CONFIG_MOD, () => ({
    ...modules[STREAM_CONFIG_MOD],
    fetchStreamingConfig: async () => ({}),
    infiniteScrollOn: () => false,
    panelsMaxWaitMs: () => 0,
    streamsProgressively: () => true,
  }));
  mock.module(RENDER_ACTIONS_MOD, () => ({
    ...modules[RENDER_ACTIONS_MOD],
    loadSidebarSuggestions: () => {},
    prepareResultsUi: () => {},
    pushSearchHistory: () => {},
    searchFailureMessage: () => "failed",
    showSearchFailure: (message: string) => failures.push(message),
  }));
  mock.module(IMG_FILTERS_MOD, () => ({
    ...modules[IMG_FILTERS_MOD],
    renderImgEngines: (timings: EngineTiming[]) => renderedTimings.push(timings),
  }));
  mock.module(MEDIA_SCROLL_MOD, () => ({
    ...modules[MEDIA_SCROLL_MOD],
    destroyMediaObserver: () => {},
    setupMediaObserver: () => {},
  }));
  mock.module(INFINITE_MOD, () => ({
    ...modules[INFINITE_MOD],
    armInfinite: () => {},
    teardownInfinite: () => {},
  }));
  mock.module(SEARCH_IMAGE_MOD, () => ({
    ...modules[SEARCH_IMAGE_MOD],
    beginImageQuery: () => {},
    currentSearchImage: () => null,
    imageQueryError: () => undefined,
    noteImageQuery: () => {},
  }));

  ({ performStreamingSearch } = await import("../../../src/client/utils/search/streaming/streaming-search"));
});

afterEach(() => {
  source = fakeSource();
  renderedTimings = [];
  failures = [];
});

afterAll(() => {
  for (const [name, real] of Object.entries(modules)) {
    mock.module(name, () => real);
  }
  (globalThis as { document?: unknown }).document = savedDocument;
  restoreEnv();
});

describe("image stream completion (production path)", () => {
  test("keeps pages recorded before stream done handler runs", async () => {
    source = fakeSource();
    state.currentType = "images";
    state.currentQuery = "cats";
    state.postMethodEnabled = false;

    await performStreamingSearch("cats", "images", () => {}, false, 1, { progressive: true });

    const seq = state.searchSeq;
    recordPageTimings(seq, 2, [pageTiming(4)]);

    source.fire("done", {
      totalTime: 100,
      engineTimings: [pageTiming(3)],
      relatedSearches: [],
    });

    const current = state.currentData?.engineTimings.find((t) => t.id === "beta");
    expect(current?.time).toBe(20);
    expect(current?.resultCount).toBe(7);
    const rendered = renderedTimings.at(-1)?.find((t) => t.id === "beta");
    expect(rendered?.time).toBe(20);
    expect(rendered?.resultCount).toBe(7);
  });

  test("keeps the results it has when the stream drops", async () => {
    source = fakeSource();
    await performStreamingSearch("cats", "images", () => {}, false, 1, { progressive: true });
    const cat = {
      title: "Cat",
      url: "https://example.test/cat",
      snippet: "",
      source: "Beta",
      sources: ["Beta"],
      score: 1,
    };

    source.fire("engine-result", {
      engine: "Beta",
      timing: pageTiming(1),
      results: [cat],
      retry: false,
      attempt: 0,
    });
    source.fire("error", {});

    expect(failures).toEqual([]);
    expect(state.currentData?.results).toEqual([cat]);
    expect(state.currentData?.engineTimings.map((row) => row.id)).toEqual(["beta"]);
  });

  test("still says the search failed when nothing arrived", async () => {
    source = fakeSource();
    await performStreamingSearch("cats", "images", () => {}, false, 1, { progressive: true });

    source.fire("error", {});

    expect(failures).toEqual(["failed"]);
  });
});

describe("web results stream", () => {
  test("keeps the placeholders until an engine has a result", async () => {
    source = fakeSource();
    let cleared = 0;
    const list = {
      addEventListener: () => {},
      appendChild: () => {},
      children: [],
      querySelectorAll: () => [],
      replaceChildren: () => cleared++,
    };
    const lookup = spyOn(document, "getElementById").mockImplementation(
      (id) => (id === "results-list" ? (list as unknown as HTMLElement) : null),
    );
    state.currentType = "web";
    await performStreamingSearch("cats", "web", () => {}, false, 1, { progressive: true });
    const answer = (results: unknown[]): void =>
      source.fire("engine-result", {
        engine: "Beta",
        timing: pageTiming(results.length),
        results,
        retry: false,
        attempt: 0,
      });

    cleared = 0;
    answer([]);
    expect(cleared).toBe(0);

    answer([{ title: "Cat", url: "https://example.test/cat", snippet: "", source: "Beta", sources: ["Beta"], score: 1 }]);
    expect(cleared).toBe(1);
    lookup.mockRestore();
  });
});
