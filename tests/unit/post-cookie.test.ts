import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { syncPostCookie } from "../../src/client/utils/app/post-cookie";
import { POST_SEARCH_COOKIE } from "../../src/shared/settings/post-search";

const realDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
const realIndexedDb = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");

let page: { cookie: string };

const _define = (name: string, value: unknown): void => {
  Object.defineProperty(globalThis, name, { value, configurable: true, writable: true });
};

const _restore = (name: string, original?: PropertyDescriptor): void => {
  if (original) Object.defineProperty(globalThis, name, original);
  else Reflect.deleteProperty(globalThis, name);
};

const _request = (settle: "onsuccess" | "onerror", result?: unknown): object => {
  const request: Record<string, unknown> = { result, error: new Error("storage is unavailable") };
  queueMicrotask(() => (request[settle] as () => void)());
  return request;
};

const _stored = (value?: unknown): object => {
  const db: Record<string, unknown> = {
    objectStoreNames: { contains: () => true },
    close: () => {},
    transaction: () => ({
      objectStore: () => ({
        get: () => {
          (db.onclose as () => void)();
          return _request("onsuccess", value);
        },
      }),
    }),
  };
  return { open: () => _request("onsuccess", db) };
};

describe("POST search cookie", () => {
  beforeEach(() => {
    page = { cookie: "" };
    _define("document", page);
  });

  afterEach(() => {
    _restore("document", realDocument);
    _restore("indexedDB", realIndexedDb);
  });

  test("tells the server about either choice", async () => {
    _define("indexedDB", _stored(true));
    await syncPostCookie();
    expect(page.cookie).toStartWith(`${POST_SEARCH_COOKIE}=1;`);
    _define("indexedDB", _stored(false));
    await syncPostCookie();
    expect(page.cookie).toStartWith(`${POST_SEARCH_COOKIE}=0;`);
  });

  test("no choice sets no cookie, and forgetting one removes it", async () => {
    _define("indexedDB", _stored());
    await syncPostCookie();
    expect(page.cookie).toBe("");
    page.cookie = `${POST_SEARCH_COOKIE}=1`;
    await syncPostCookie();
    expect(page.cookie).toContain("max-age=0");
  });

  test("a choice that cannot be read is left alone", async () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    page.cookie = `${POST_SEARCH_COOKIE}=1`;
    _define("indexedDB", { open: () => _request("onerror") });
    await syncPostCookie();
    warn.mockRestore();
    expect(page.cookie).toBe(`${POST_SEARCH_COOKIE}=1`);
  });
});
