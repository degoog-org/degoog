import { afterEach, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { JPEG_XL_IMAGES } from "../../src/client/constants";
import { syncJpegXlCookie } from "../../src/client/utils/app/jpeg-xl";
import { applyDefaults } from "../../src/client/utils/storage/sync";
import { JPEG_XL_OFF_COOKIE } from "../../src/shared/jpeg-xl";

const OPTED_OUT = `${JPEG_XL_OFF_COOKIE}=1`;
const realDocument = Object.getOwnPropertyDescriptor(globalThis, "document");
const realWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
const realIndexedDb = Object.getOwnPropertyDescriptor(globalThis, "indexedDB");

let page: { cookie: string };

const _define = (name: string, value: unknown): void => {
  Object.defineProperty(globalThis, name, {
    value,
    configurable: true,
    writable: true,
  });
};

const _restore = (name: string, original?: PropertyDescriptor): void => {
  if (original) Object.defineProperty(globalThis, name, original);
  else Reflect.deleteProperty(globalThis, name);
};

const _request = (settle: "onsuccess" | "onerror", result?: unknown): object => {
  const request: Record<string, unknown> = {
    result,
    error: new Error("storage is unavailable"),
  };
  queueMicrotask(() => (request[settle] as () => void)());
  return request;
};

const _storage = (read: () => object, written: unknown[] = []): object => {
  const db: Record<string, unknown> = {
    objectStoreNames: { contains: () => true },
    close: () => {},
    transaction: () => ({
      objectStore: () => ({
        get: () => {
          (db.onclose as () => void)();
          return read();
        },
        put: (value: unknown) => {
          written.push(value);
          return _request("onsuccess");
        },
      }),
    }),
  };
  return { open: () => _request("onsuccess", db) };
};

describe("jpeg xl opt-out cookie", () => {
  beforeEach(() => {
    page = { cookie: OPTED_OUT };
    _define("document", page);
  });

  afterEach(() => {
    _restore("document", realDocument);
    _restore("window", realWindow);
    _restore("indexedDB", realIndexedDb);
  });

  test("an opt-out survives storage that cannot be read", async () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    _define("indexedDB", { open: () => _request("onerror") });
    await syncJpegXlCookie();
    warn.mockRestore();
    expect(page.cookie).toBe(OPTED_OUT);
  });

  test("instance defaults never replace a choice that cannot be read", async () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    const written: unknown[] = [];
    _define("window", {
      __DEGOOG_SYNCED_DEFAULTS__: { [JPEG_XL_IMAGES]: true },
    });
    _define(
      "indexedDB",
      _storage(() => _request("onerror"), written),
    );
    await applyDefaults();
    warn.mockRestore();
    expect(written).toEqual([]);
    expect(page.cookie).toBe(OPTED_OUT);
  });

  test("a preference that was reset removes the opt-out", async () => {
    _define("indexedDB", _storage(() => _request("onsuccess")));
    await syncJpegXlCookie();
    expect(page.cookie).toContain("max-age=0");
  });
});
