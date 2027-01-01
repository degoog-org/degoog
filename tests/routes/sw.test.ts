import { describe, test, expect, beforeAll } from "bun:test";

let swRouter: {
  request: (req: Request | string) => Response | Promise<Response>;
};

beforeAll(async () => {
  const mod = await import("../../src/server/routes/sw");
  swRouter = mod.default;
});

describe("routes/sw", () => {
  test("GET /sw.js returns 200 and JavaScript", async () => {
    const res = await swRouter.request("http://localhost/sw.js");
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Type")).toContain("javascript");
    const text = await res.text();
    expect(text.length).toBeGreaterThan(0);
  });
});

type Listener = (event: Record<string, unknown>) => void;
type Outcome = { redirectedTo: string | null; sentToServer: string[]; handled: boolean };

const SEARCH = "http://localhost/search?q=embarrassing+rash&type=news";
const PATIENCE_MS = 1000;

const workingStorage = (values: Map<string, unknown>): unknown => ({
  open: () => {
    const request: Record<string, unknown> = {};
    const store = {
      get: (key: string) => {
        const read: { result?: unknown; onsuccess?: () => void } = { result: values.get(key) };
        queueMicrotask(() => read.onsuccess?.());
        return read;
      },
      put: (value: unknown, key: string) => void values.set(key, value),
      delete: ({ low, high }: { low: string; high: string }) => {
        for (const key of [...values.keys()]) if (key >= low && key <= high) values.delete(key);
      },
    };
    request.result = {
      close: () => {},
      transaction: () => {
        const tx: { oncomplete?: () => void; objectStore: () => typeof store } = {
          objectStore: () => store,
        };
        setTimeout(() => tx.oncomplete?.(), 5);
        return tx;
      },
    };
    queueMicrotask(() => (request.onsuccess as () => void)());
    return request;
  },
});

const brokenStorage = {
  open: () => {
    throw new Error("storage is off");
  },
};

const silentStorage = { open: () => ({}) };

const navigate = async (
  storage: unknown,
  url = SEARCH,
  request: { method?: string; mode?: string } = {},
): Promise<Outcome> => {
  const body = await (await swRouter.request("http://localhost/sw.js")).text();
  const listeners = new Map<string, Listener>();
  const sentToServer: string[] = [];
  const worker = {
    registration: { scope: "http://localhost/" },
    location: new URL("http://localhost/sw.js"),
    addEventListener: (type: string, listener: Listener) => listeners.set(type, listener),
  };
  new Function("self", "indexedDB", "caches", "fetch", "IDBKeyRange", "console", body)(
    worker,
    storage,
    {},
    async (req: { url: string }) => {
      sentToServer.push(req.url);
      return new Response("page");
    },
    { bound: (low: string, high: string) => ({ low, high }) },
    { warn: () => {} },
  );
  let answer: Promise<Response> | null = null;
  listeners.get("fetch")?.({
    request: { url, method: "GET", mode: "navigate", ...request },
    respondWith: (res: Promise<Response>) => (answer = res),
  });
  const res = answer ? await (answer as Promise<Response>) : null;
  return { redirectedTo: res?.headers.get("location") ?? null, sentToServer, handled: !!answer };
};

describe("searches opened by the browser itself", () => {
  test("with POST on, the search stays in the browser", async () => {
    const values = new Map<string, unknown>([["post_method_enabled", true]]);
    const { redirectedTo, sentToServer } = await navigate(workingStorage(values));
    expect(sentToServer).toEqual([]);
    expect(redirectedTo).toStartWith("http://localhost/search#caught-");
    expect(redirectedTo).not.toContain("rash");
    const id = redirectedTo?.split("#caught-")[1];
    expect(values.get(`caught_search:${id}`)).toBe("?q=embarrassing+rash&type=news");
  });

  test("a search nobody picked up is forgotten, a recent one is not", async () => {
    const recent = `caught_search:${Date.now()}-recent`;
    const values = new Map<string, unknown>([
      ["post_method_enabled", true],
      ["caught_search:1000000000000-old", "?q=old"],
      [recent, "?q=recent"],
    ]);
    await navigate(workingStorage(values));
    expect(values.has("caught_search:1000000000000-old")).toBe(false);
    expect(values.has(recent)).toBe(true);
    expect(values.get("post_method_enabled")).toBe(true);
  });

  test("with POST off, nothing changes", async () => {
    for (const values of [new Map(), new Map([["post_method_enabled", false]])]) {
      const { redirectedTo, sentToServer } = await navigate(workingStorage(values));
      expect(redirectedTo).toBeNull();
      expect(sentToServer).toEqual([SEARCH]);
    }
  });

  test("broken storage never blocks a search", async () => {
    const { sentToServer } = await navigate(brokenStorage);
    expect(sentToServer).toEqual([SEARCH]);
  });

  test("storage that never answers only holds a search up briefly", async () => {
    const start = performance.now();
    const { sentToServer } = await navigate(silentStorage);
    expect(sentToServer).toEqual([SEARCH]);
    expect(performance.now() - start).toBeLessThan(PATIENCE_MS * 2);
  });

  test("other requests are left alone", async () => {
    const storage = workingStorage(new Map([["post_method_enabled", true]]));
    expect((await navigate(storage, "http://localhost/search")).handled).toBe(false);
    expect((await navigate(storage, "http://localhost/nojs/search?q=a")).handled).toBe(false);
    expect((await navigate(storage, SEARCH, { mode: "cors" })).handled).toBe(false);
    expect((await navigate(storage, SEARCH, { method: "POST" })).handled).toBe(false);
  });
});
