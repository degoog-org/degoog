import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import { state } from "../../../src/client/state";
import { MAX_PAGE } from "../../../src/client/constants";
import { installClientEnv } from "../../helpers/client-env";

const savedDocument = (globalThis as { document?: unknown }).document;
const savedHistory = (globalThis as { history?: unknown }).history;
const savedFetch = globalThis.fetch;

const ENGINES_MOD = "../../../src/client/utils/search/engines";
const RENDER_ACTIONS_MOD = "../../../src/client/utils/search/actions/search-actions-render";
const SEARCH_UTILS_MOD = "../../../src/client/utils/search/search-utils";
const MEDIA_SCROLL_MOD = "../../../src/client/modules/media/media-scroll";
const INFINITE_MOD = "../../../src/client/modules/renderer/infinite-scroll/infinite-scroll";
const SIDEBAR_MOD = "../../../src/client/modules/renderer/sidebar/render-sidebar";

let restoreEnv: () => void;
let performTabSearch: (query: string, tabId: string, page?: number) => Promise<void>;
let modules: Record<string, Record<string, unknown>>;
const prepared: [string, string][] = [];

beforeAll(async () => {
  restoreEnv = installClientEnv();
  Object.assign(globalThis, {
    document: {
      getElementById: () => null,
      querySelector: () => null,
      querySelectorAll: () => [],
    },
    history: { pushState: () => {}, replaceState: () => {} },
  });
  globalThis.fetch = (async () =>
    new Response(JSON.stringify({ results: [], totalPages: 1 }), {
      headers: { "Content-Type": "application/json" },
    })) as unknown as typeof fetch;

  const names = [
    ENGINES_MOD,
    RENDER_ACTIONS_MOD,
    SEARCH_UTILS_MOD,
    MEDIA_SCROLL_MOD,
    INFINITE_MOD,
    SIDEBAR_MOD,
  ];
  modules = {};
  for (const name of names) modules[name] = { ...(await import(name)) };

  mock.module(ENGINES_MOD, () => ({ ...modules[ENGINES_MOD], getEngines: async () => ({}) }));
  mock.module(RENDER_ACTIONS_MOD, () => ({
    ...modules[RENDER_ACTIONS_MOD],
    prepareResultsUi: (query: string, type: string) => prepared.push([query, type]),
  }));
  mock.module(SEARCH_UTILS_MOD, () => ({
    ...modules[SEARCH_UTILS_MOD],
    currentKnowledgePanels: () => [],
    streamSlotPanels: async () => {},
  }));
  mock.module(MEDIA_SCROLL_MOD, () => ({
    ...modules[MEDIA_SCROLL_MOD],
    destroyMediaObserver: () => {},
    setupMediaObserver: () => {},
  }));
  mock.module(INFINITE_MOD, () => ({ ...modules[INFINITE_MOD], teardownInfinite: () => {} }));
  mock.module(SIDEBAR_MOD, () => ({ ...modules[SIDEBAR_MOD], renderSidebar: () => {} }));

  ({ performTabSearch } = await import("../../../src/client/modules/tabs/tab-search"));
});

afterAll(() => {
  for (const [name, real] of Object.entries(modules)) mock.module(name, () => real);
  (globalThis as { document?: unknown }).document = savedDocument;
  (globalThis as { history?: unknown }).history = savedHistory;
  globalThis.fetch = savedFetch;
  restoreEnv();
});

describe("plugin tab search paging", () => {
  test("forgets the page count of the previous search", async () => {
    state.currentQuery = "dogs";
    state.currentType = "web";
    state.currentPage = 4;
    state.lastPage = 7;
    state.imagePage = 4;
    state.imageLastPage = 3;
    state.postMethodEnabled = false;

    await performTabSearch("cats", "my-tab", 2);

    expect(state.lastPage).toBeNull();
    expect(state.currentPage).toBe(2);
    expect(state.imagePage).toBe(2);
    expect(state.imageLastPage).toBe(MAX_PAGE);
    expect(state.currentType).toBe("tab:my-tab");
    expect(prepared).toEqual([["cats", "tab:my-tab"]]);
  });
});
