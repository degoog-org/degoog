import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import { state } from "../../../src/client/state";
import { installClientEnv } from "../../helpers/client-env";

const DB_MOD = "../../../src/client/utils/storage/db";
const SEARCH_ADDRESS = "http://localhost/search?q=embarrassing+rash&type=news";

const globals = globalThis as { history?: unknown; document?: unknown };
const savedHistory = globals.history;
const savedDocument = globals.document;
const savedPost = state.postMethodEnabled;

let stored: boolean | null = null;
const caught = new Map<string, string>();
let address = new URL(SEARCH_ADDRESS);
let entry: unknown = null;
let restoreEnv: () => void;
let realDb: Record<string, unknown>;
let postMethod: typeof import("../../../src/client/utils/net/post-method");
let takeCaughtSearch: typeof import("../../../src/client/utils/net/caught-search").takeCaughtSearch;
let pushSearchHistory: typeof import("../../../src/client/utils/search/actions/search-actions-render").pushSearchHistory;

const go = (next: unknown, _title: string, url: string): void => {
  entry = next;
  address = new URL(url, address);
};

beforeAll(async () => {
  restoreEnv = installClientEnv();
  Object.defineProperty(window, "location", { get: () => address, configurable: true });
  globals.history = {
    get state() {
      return entry;
    },
    pushState: go,
    replaceState: go,
  };
  globals.document = { getElementById: () => null, querySelectorAll: () => [] };
  realDb = { ...(await import(DB_MOD)) };
  mock.module(DB_MOD, () => ({
    ...realDb,
    idbGet: async (key: string) => (key === "post_method_enabled" ? stored : (caught.get(key) ?? null)),
    idbDel: async (key: string) => void caught.delete(key),
  }));
  postMethod = await import("../../../src/client/utils/net/post-method");
  ({ takeCaughtSearch } = await import("../../../src/client/utils/net/caught-search"));
  ({ pushSearchHistory } = await import(
    "../../../src/client/utils/search/actions/search-actions-render"
  ));
});

beforeEach(() => {
  stored = null;
  address = new URL(SEARCH_ADDRESS);
  entry = { degoog: true, query: "embarrassing rash" };
  state.postMethodEnabled = false;
});

afterAll(() => {
  mock.module(DB_MOD, () => realDb);
  globals.history = savedHistory;
  globals.document = savedDocument;
  state.postMethodEnabled = savedPost;
  restoreEnv();
});

describe("POST search and the address bar", () => {
  test("POST stays off until somebody turns it on", async () => {
    await postMethod.refreshPostMethod();
    expect(state.postMethodEnabled).toBe(false);
    expect(address.href).toBe(SEARCH_ADDRESS);
  });

  test("an open tab picks up POST and drops the search from its address", async () => {
    stored = true;
    await postMethod.refreshPostMethod();
    expect(state.postMethodEnabled).toBe(true);
    expect(address.href).toBe("http://localhost/search");
    expect(entry).toEqual({ degoog: true, query: "embarrassing rash" });
  });

  test("an unreadable setting never switches POST off", async () => {
    state.postMethodEnabled = true;
    await postMethod.refreshPostMethod();
    expect(state.postMethodEnabled).toBe(true);
    expect(address.href).toBe("http://localhost/search");
  });

  test("a search the service worker caught is read once, then forgotten", async () => {
    state.postMethodEnabled = true;
    caught.set("caught_search:1-a", "?q=embarrassing+rash&type=news");
    address = new URL("http://localhost/search#caught-1-a");
    const params = await takeCaughtSearch();
    expect(params?.get("q")).toBe("embarrassing rash");
    expect(params?.get("type")).toBe("news");
    expect(await takeCaughtSearch()).toBeNull();
    postMethod.hideSearchFromAddress();
    expect(address.href).toBe("http://localhost/search");
  });

  test("without a caught search the address is used as before", async () => {
    expect(await takeCaughtSearch()).toBeNull();
    expect(address.href).toBe(SEARCH_ADDRESS);
  });

  test("an address without a search is left alone", () => {
    state.postMethodEnabled = true;
    address = new URL("http://localhost/?theme=dark");
    postMethod.hideSearchFromAddress();
    expect(address.href).toBe("http://localhost/?theme=dark");
  });

  test("searching and paging never write the search with POST on", () => {
    state.postMethodEnabled = true;
    for (const type of ["web", "news", "images"]) {
      for (const page of [1, 2]) {
        for (const isInit of [true, false]) {
          pushSearchHistory("embarrassing rash", type, page, isInit);
          expect(address.href).toBe("http://localhost/search");
        }
      }
    }
  });
});
