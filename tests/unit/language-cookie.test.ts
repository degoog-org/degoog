import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { syncLanguageCookie } from "../../src/client/utils/app/language";
import { LANGUAGE_COOKIE } from "../../src/shared/settings/instance-language";
import { LANGUAGE_KEY, SYNC_KEYS } from "../../src/shared/settings/sync";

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

describe("visitor language cookie", () => {
  beforeEach(() => {
    page = { cookie: "" };
    _define("document", page);
  });

  afterEach(() => {
    _restore("document", realDocument);
    _restore("indexedDB", realIndexedDb);
  });

  test("a saved language reaches the server, also when arriving from another site", async () => {
    _define("indexedDB", _stored("it"));
    await syncLanguageCookie();
    expect(page.cookie).toStartWith(`${LANGUAGE_COOKIE}=it;`);
    expect(page.cookie).toContain("samesite=lax");
  });

  test("no saved language sets no cookie", async () => {
    _define("indexedDB", _stored());
    await syncLanguageCookie();
    expect(page.cookie).toBe("");
  });

  test("a forgotten language removes the cookie", async () => {
    page.cookie = `${LANGUAGE_COOKIE}=it`;
    _define("indexedDB", _stored());
    await syncLanguageCookie();
    expect(page.cookie).toContain("max-age=0");
  });

  test("a language that cannot be read is left alone", async () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    page.cookie = `${LANGUAGE_COOKIE}=it`;
    _define("indexedDB", { open: () => _request("onerror") });
    await syncLanguageCookie();
    warn.mockRestore();
    expect(page.cookie).toBe(`${LANGUAGE_COOKIE}=it`);
  });

  test("an admin's own language is never published as an instance default", () => {
    expect(SYNC_KEYS as readonly string[]).not.toContain(LANGUAGE_KEY);
  });
});
