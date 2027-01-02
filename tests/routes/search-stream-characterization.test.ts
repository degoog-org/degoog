import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import { createServer, type AddressInfo } from "node:net";
import { Hono } from "hono";
import type { SearchEngine } from "../../src/server/types/extension";
import type { ScoredResult, SearchResult } from "../../src/shared/search-types";
import { SentinelBreach, THREAT_LEVEL } from "../../src/server/utils/security/sentinel";

const { initServerKey } = await import("../../src/server/utils/security/server-key");
await initServerKey();

const ENGINES_MOD = "../../src/server/extensions/engines/catalog";
const ENGINE_SETTINGS_MOD = "../../src/server/extensions/engines/engine-settings";
const SERVER_SETTINGS_MOD = "../../src/server/utils/settings/server-settings";
const PLUGIN_SETTINGS_MOD = "../../src/server/utils/settings/plugin-settings";
const INDEXER_MOD = "../../src/server/indexer/store/record";
const INTERCEPTS_MOD = "../../src/server/utils/extension-support/run-interceptors";
const OUTGOING_MOD = "../../src/server/utils/net/outgoing";
const TRANSPORTS_MOD = "../../src/server/extensions/transports/registry";
const DOMAIN_RULES_MOD = "../../src/server/search/domain-rules";

const enginesReal = { ...(await import(ENGINES_MOD)) };
const engineSettingsReal = { ...(await import(ENGINE_SETTINGS_MOD)) };
const serverSettingsReal = { ...(await import(SERVER_SETTINGS_MOD)) };
const pluginSettingsReal = { ...(await import(PLUGIN_SETTINGS_MOD)) };
const indexerReal = { ...(await import(INDEXER_MOD)) };
const interceptsReal = { ...(await import(INTERCEPTS_MOD)) };
const outgoingReal = { ...(await import(OUTGOING_MOD)) };
const transportsReal = { ...(await import(TRANSPORTS_MOD)) };
const domainRulesReal = { ...(await import(DOMAIN_RULES_MOD)) };

const { strikeOut } = await import("../../src/server/utils/net/proxy-bench");
const { rosterIdFor } = await import("../../src/server/utils/net/proxy-roster");
const { DEGOOG_ENGINE_NAME } = await import("../../src/shared/search-types");

type EngineEntry = { id: string; instance: SearchEngine; score?: number };
type SseEvent = { event: string; data: Record<string, unknown> };

let indexCalls: { enabled: boolean; urls: string[] }[] = [];
let attemptsByEngine: Record<string, number> = {};
let queryCounter = 0;

const uniqueQuery = (label: string): string => `${label}-${++queryCounter}`;

const makeResult = (source: string, n: number): SearchResult => ({
  title: `${source} ${n}`,
  url: `https://${source.toLowerCase()}.test/${n}`,
  snippet: `${source} snippet ${n}`,
  source,
});

const makeEngine = (name: string, count: number, pages?: number): EngineEntry => ({
  id: `${name.toLowerCase()}-engine`,
  instance: {
    name,
    executeSearch: async (_query, _page, _timeFilter, context) => {
      attemptsByEngine[name] = (attemptsByEngine[name] ?? 0) + 1;
      if (pages !== undefined) context?.pagination?.({ total: pages });
      return Array.from({ length: count }, (_u, i) => makeResult(name, i + 1));
    },
  },
});

const emptyThenFull = (name: string, emptyRuns: number): EngineEntry => ({
  id: `${name.toLowerCase()}-engine`,
  instance: {
    name,
    executeSearch: async () => {
      const attempt = (attemptsByEngine[name] = (attemptsByEngine[name] ?? 0) + 1);
      return attempt > emptyRuns ? [makeResult(name, 1)] : [];
    },
  },
});

const harness = (opts: {
  engines?: EngineEntry[];
  settings?: Record<string, unknown>;
  indexReturns?: string[];
  indexThrows?: boolean;
  timeoutMs?: string;
  engineSettings?: Record<string, string>;
}): void => {
  const engines = opts.engines ?? [];
  const active = engines.map((e) => ({
    id: e.id,
    instance: e.instance,
    score: e.score ?? 1,
  }));

  mock.module(ENGINES_MOD, () => ({
    ...enginesReal,
    getActiveWebEngines: async () => active,
    getEnginesForCustomType: async () => active,
    getEngineMap: () => Object.fromEntries(engines.map((e) => [e.id, e.instance])),
    getEngineIdByInstance: (instance: SearchEngine) =>
      engines.find((e) => e.instance === instance)?.id,
    getEngineSettingsView: async () => ({}),
    getEngineDefaultTransport: () => undefined,
  }));
  mock.module(ENGINE_SETTINGS_MOD, () => ({
    ...engineSettingsReal,
    engineFullSchema: () => [],
  }));

  mock.module(SERVER_SETTINGS_MOD, () => ({
    ...serverSettingsReal,
    getInstanceSettings: async () => opts.settings ?? {},
  }));
  mock.module(PLUGIN_SETTINGS_MOD, () => ({
    ...pluginSettingsReal,
    getSettings: async () => ({
      ...(opts.timeoutMs ? { timeoutMs: opts.timeoutMs } : {}),
      ...opts.engineSettings,
    }),
  }));
  mock.module(INTERCEPTS_MOD, () => ({
    ...interceptsReal,
    runIntercepts: async (query: string) => ({ query, overrides: {} }),
  }));
  mock.module(INDEXER_MOD, () => ({
    ...indexerReal,
    maybeIndex: async (
      enabled: boolean,
      _query: string,
      _type: string,
      results: ScoredResult[],
    ) => {
      indexCalls.push({ enabled, urls: results.map((r) => r.url) });
      if (opts.indexThrows) throw new Error("indexer database went away");
      return opts.indexReturns ?? [];
    },
  }));
};

const call = async (query: string, extra = ""): Promise<Response> => {
  const router = (await import("../../src/server/routes/search/stream")).default;
  return router.request(
    new Request(`http://localhost/api/search/stream?q=${encodeURIComponent(query)}${extra}`),
  );
};

const readEvents = async (res: Response): Promise<SseEvent[]> => {
  const raw = await res.text();
  return raw
    .split("\n\n")
    .filter((chunk) => chunk.trim().length > 0)
    .map((chunk) => {
      const event = /^event: (.+)$/m.exec(chunk)?.[1] ?? "";
      const data = /^data: (.+)$/m.exec(chunk)?.[1] ?? "{}";
      return { event, data: JSON.parse(data) as Record<string, unknown> };
    });
};

beforeEach(() => {
  indexCalls = [];
  attemptsByEngine = {};
});

afterEach(() => {
  mock.module(ENGINES_MOD, () => enginesReal);
  mock.module(ENGINE_SETTINGS_MOD, () => engineSettingsReal);
  mock.module(SERVER_SETTINGS_MOD, () => serverSettingsReal);
  mock.module(PLUGIN_SETTINGS_MOD, () => pluginSettingsReal);
  mock.module(INDEXER_MOD, () => indexerReal);
  mock.module(INTERCEPTS_MOD, () => interceptsReal);
  mock.module(DOMAIN_RULES_MOD, () => domainRulesReal);
});

describe("GET /api/search/stream request handling", () => {
  test("a blank query is rejected before any engine runs", async () => {
    harness({ engines: [makeEngine("Alpha", 1)] });
    const res = await call("   ");

    expect(res.status).toBe(400);
    expect(attemptsByEngine).toEqual({});
  });

  test("no active engines still streams, with a lone done and no timings", async () => {
    harness({ engines: [] });
    const res = await call(uniqueQuery("noengines"));

    expect(res.status).toBe(200);
    expect(res.headers.get("content-type")).toBe("text/event-stream");
    const events = await readEvents(res);
    expect(events.map((e) => e.event)).toEqual(["done"]);
    expect(events[0].data.engineTimings).toEqual([]);
  });

  test("a live stream carries the event-stream headers", async () => {
    harness({ engines: [makeEngine("Alpha", 1)] });
    const res = await call(uniqueQuery("headers"));

    expect(res.headers.get("content-type")).toBe("text/event-stream");
    expect(res.headers.get("cache-control")).toBe("no-cache");
    expect(res.headers.get("x-accel-buffering")).toBe("no");
    await res.text();
  });
});

describe("GET /api/search/stream event sequence", () => {
  test("one engine-result per engine, then a single done", async () => {
    harness({ engines: [makeEngine("Alpha", 2), makeEngine("Beta", 1)] });
    const events = await readEvents(await call(uniqueQuery("sequence")));

    expect(events.map((e) => e.event)).toEqual([
      "engine-result",
      "engine-result",
      "done",
    ]);
    expect(events.at(-1)?.event).toBe("done");
  });

  test("each engine-result carries that engine's name and the merged set so far", async () => {
    harness({ engines: [makeEngine("Alpha", 2), makeEngine("Beta", 1)] });
    const events = await readEvents(await call(uniqueQuery("cumulative")));
    const results = events.filter((e) => e.event === "engine-result");

    const counts = results.map(
      (e) => (e.data.results as ScoredResult[]).length,
    );
    expect(counts).toEqual([2, 3]);
    expect(results.map((e) => e.data.engine)).toEqual(["Alpha", "Beta"]);
    expect(results.every((e) => e.data.retry === false)).toBe(true);
  });

  test("an empty engine finishing last still sends signed thumbnails", async () => {
    const withThumb: EngineEntry = {
      id: "thumb-engine",
      instance: {
        name: "Thumb",
        executeSearch: async () => [
          { ...makeResult("Thumb", 1), thumbnail: "https://img.test/t.png" },
        ],
      },
    };
    const lateEmpty: EngineEntry = {
      id: "late-engine",
      instance: {
        name: "Late",
        executeSearch: async () => {
          await Bun.sleep(20);
          return [];
        },
      },
    };
    harness({ engines: [withThumb, lateEmpty] });
    const events = await readEvents(await call(uniqueQuery("late-empty")));
    const late = events.find((e) => e.event === "engine-result" && e.data.engine === "Late");
    const [only] = late?.data.results as ScoredResult[];

    expect(only.thumbnail).toStartWith("/api/proxy/image?url=");
  });

  test("done reports timings, page total and the indexed urls", async () => {
    harness({
      engines: [makeEngine("Alpha", 1, 6), makeEngine("Beta", 1, 3)],
      settings: { degoogIndexerEnabled: true },
      indexReturns: ["https://alpha.test/1"],
    });
    const events = await readEvents(await call(uniqueQuery("done")));
    const done = events.at(-1);

    expect(done?.event).toBe("done");
    expect(done?.data.relatedSearches).toEqual([]);
    expect(
      (done?.data.engineTimings as { name: string }[]).map((t) => t.name).sort(),
    ).toEqual(["Alpha", "Beta"]);
    expect(done?.data.indexedUrls).toEqual(["https://alpha.test/1"]);
    expect(done?.data.totalPages).toMatchSnapshot();
  });

  test("the stream indexes a basis with the degoog engine stripped out", async () => {
    harness({
      engines: [makeEngine("Alpha", 1), makeEngine(DEGOOG_ENGINE_NAME, 1)],
      settings: { degoogIndexerEnabled: true },
    });
    await readEvents(await call(uniqueQuery("basis")));

    expect(indexCalls).toHaveLength(1);
    expect(indexCalls[0].enabled).toBe(true);
    expect(indexCalls[0].urls).toEqual(["https://alpha.test/1"]);
  });

  test("the indexer is told it is off when the setting is off", async () => {
    harness({ engines: [makeEngine("Alpha", 1)], settings: {} });
    await readEvents(await call(uniqueQuery("indexoff")));

    expect(indexCalls[0].enabled).toBe(false);
  });
});

describe("GET /api/search/stream client disconnect", () => {
  test("cancelling the reader aborts the engine's outgoing request", async () => {
    let captured: AbortSignal | undefined;
    let releaseFetch: (() => void) | undefined;
    let announceFetch: (() => void) | undefined;
    const fetchStarted = new Promise<void>((resolve) => {
      announceFetch = resolve;
    });

    mock.module(OUTGOING_MOD, () => ({
      ...outgoingReal,
      outgoingFetch: async (_url: string, init?: RequestInit) => {
        captured = init?.signal ?? undefined;
        announceFetch?.();
        await new Promise<void>((resolve) => {
          releaseFetch = resolve;
        });
        return new Response("", { status: 200 });
      },
    }));

    const fetching: EngineEntry = {
      id: "fetching-engine",
      instance: {
        name: "Fetching",
        executeSearch: async (_query, _page, _timeFilter, context) => {
          await context?.fetch?.("https://engine.test/search");
          return [];
        },
      },
    };
    harness({ engines: [fetching] });

    const res = await call(uniqueQuery("cancel"));
    const reader = res.body?.getReader();
    expect(reader).toBeDefined();

    await fetchStarted;
    expect(captured).toBeDefined();
    expect(captured?.aborted).toBe(false);

    await reader?.cancel();

    expect(captured?.aborted).toBe(true);
    releaseFetch?.();
    mock.module(OUTGOING_MOD, () => outgoingReal);
  });
});

const answering = (name: string, httpStatus: number): EngineEntry => ({
  id: `${name.toLowerCase()}-engine`,
  instance: {
    name,
    executeSearch: async (_query, _page, _timeFilter, context) => {
      attemptsByEngine[name] = (attemptsByEngine[name] ?? 0) + 1;
      context?.sentinel?.({ ok: false, status: httpStatus }, name);
      return [];
    },
  },
});

describe("GET /api/search/stream auto-retry", () => {
  test("an empty engine is retried and emits engine-retry until it yields", async () => {
    harness({
      engines: [emptyThenFull("Flaky", 2)],
      settings: { streamingAutoRetry: true, streamingMaxRetries: "3" },
    });
    const events = await readEvents(await call(uniqueQuery("retry")));

    expect(events.map((e) => e.event)).toEqual([
      "engine-retry",
      "engine-retry",
      "engine-result",
      "done",
    ]);
    expect(attemptsByEngine.Flaky).toBe(3);
    const final = events.find((e) => e.event === "engine-result");
    expect(final?.data.retry).toBe(true);
    expect(final?.data.attempt).toBe(2);
  });

  test("retries stop at the configured maximum", async () => {
    harness({
      engines: [emptyThenFull("Hopeless", 99)],
      settings: { streamingAutoRetry: true, streamingMaxRetries: "2" },
    });
    const events = await readEvents(await call(uniqueQuery("retrymax")));

    expect(attemptsByEngine.Hopeless).toBe(3);
    expect(events.filter((e) => e.event === "engine-retry")).toHaveLength(2);
    const result = events.find((e) => e.event === "engine-result");
    expect(result?.data.retry).toBe(false);
    expect((result?.data.results as ScoredResult[]).length).toBe(0);
  });

  const failing = (
    name: string,
    message: string,
    emptyRuns = 0,
    errorName = "Error",
  ): EngineEntry => ({
    id: `${name.toLowerCase()}-engine`,
    instance: {
      name,
      executeSearch: async () => {
        const attempt = (attemptsByEngine[name] = (attemptsByEngine[name] ?? 0) + 1);
        if (attempt > emptyRuns) throw Object.assign(new Error(message), { name: errorName });
        return [];
      },
    },
  });

  test("an engine that hits its own deadline is not retried", async () => {
    harness({
      engines: [failing("Slow", "Engine timeout", 0, "TimeoutError")],
      settings: { streamingAutoRetry: true, streamingMaxRetries: "2" },
    });
    const events = await readEvents(await call(uniqueQuery("timeout")));

    expect(attemptsByEngine.Slow).toBe(1);
    expect(events.filter((e) => e.event === "engine-retry")).toHaveLength(0);
    const timing = events.find((e) => e.event === "engine-result")?.data.timing as { status: string };
    expect(timing.status).toBe("timeout");
  });

  test("a real deadline beats an engine that rejects the moment it is aborted", async () => {
    harness({
      engines: [
        {
          id: "abortaware-engine",
          instance: {
            name: "AbortAware",
            executeSearch: (_query, _page, _timeFilter, context) => {
              attemptsByEngine.AbortAware = (attemptsByEngine.AbortAware ?? 0) + 1;
              return new Promise((_resolve, reject) => {
                context?.signal?.addEventListener("abort", () => reject(new Error("aborted")));
              });
            },
          },
        },
      ],
      settings: { streamingAutoRetry: true, streamingMaxRetries: "2" },
      timeoutMs: "20",
    });
    const events = await readEvents(await call(uniqueQuery("deadline")));

    expect(attemptsByEngine.AbortAware).toBe(1);
    expect(events.filter((e) => e.event === "engine-retry")).toHaveLength(0);
    const timing = events.find((e) => e.event === "engine-result")?.data.timing as { status: string };
    expect(timing.status).toBe("timeout");
  });

  test("a cached timeout still gets one fresh attempt", async () => {
    harness({
      engines: [failing("Cachey", "Engine timeout", 0, "TimeoutError")],
      settings: { streamingAutoRetry: true, streamingMaxRetries: "2" },
    });
    const query = uniqueQuery("cachedtimeout");
    await readEvents(await call(query));
    const events = await readEvents(await call(query));

    expect(attemptsByEngine.Cachey).toBe(2);
    expect(events.filter((e) => e.event === "engine-retry")).toHaveLength(1);
    const timing = events.find((e) => e.event === "engine-result")?.data.timing as { status: string };
    expect(timing.status).toBe("timeout");
  });

  test("a deadline hit on a retry attempt stops further retries", async () => {
    harness({
      engines: [failing("LateSlow", "Engine timeout", 1, "TimeoutError")],
      settings: { streamingAutoRetry: true, streamingMaxRetries: "3" },
    });
    await readEvents(await call(uniqueQuery("latetimeout")));

    expect(attemptsByEngine.LateSlow).toBe(2);
  });

  test("a transient network timeout is still retried", async () => {
    harness({
      engines: [failing("Flappy", "Connect Timeout Error", 0, "ConnectTimeoutError")],
      settings: { streamingAutoRetry: true, streamingMaxRetries: "2" },
    });
    await readEvents(await call(uniqueQuery("transient")));

    expect(attemptsByEngine.Flappy).toBe(3);
  });

  const captchaWall = (name: string): EngineEntry => ({
    id: `${name.toLowerCase()}-engine`,
    instance: {
      name,
      executeSearch: async () => {
        attemptsByEngine[name] = (attemptsByEngine[name] ?? 0) + 1;
        throw new SentinelBreach(THREAT_LEVEL.CAPTCHA, `${name} served a captcha`);
      },
    },
  });

  const refusals: { status: string; engine: EngineEntry }[] = [
    { status: THREAT_LEVEL.RATE_LIMITED, engine: answering("Limited", 429) },
    { status: THREAT_LEVEL.BLOCKED, engine: answering("Forbidden", 403) },
    { status: THREAT_LEVEL.CAPTCHA, engine: captchaWall("Captcha") },
  ];

  for (const { status, engine } of refusals) {
    test(`a ${status} engine is asked once, and not again while the refusal is cached`, async () => {
      harness({
        engines: [engine],
        settings: { streamingAutoRetry: true, streamingMaxRetries: "2" },
      });
      const query = uniqueQuery(status);
      const first = await readEvents(await call(query));
      const afterFirst = attemptsByEngine[engine.instance.name];
      const second = await readEvents(await call(query));
      const afterSecond = attemptsByEngine[engine.instance.name];

      expect({ afterFirst, afterSecond }).toEqual({ afterFirst: 1, afterSecond: 1 });
      for (const events of [first, second]) {
        expect(events.map((e) => e.event)).toEqual(["engine-result", "done"]);
        expect((events[0].data.timing as { status: string }).status).toBe(status);
      }
    });

    test(`a manual retry still reaches a ${status} engine`, async () => {
      harness({
        engines: [engine],
        settings: { streamingAutoRetry: true, streamingMaxRetries: "2" },
      });
      const query = uniqueQuery(`manual-${status}`);
      await readEvents(await call(query));
      const before = attemptsByEngine[engine.instance.name];
      const { registerSearchRoutes } = await import("../../src/server/routes/search/search-routes");
      const router = new Hono();
      registerSearchRoutes(router);
      const res = await router.request(
        `http://localhost/api/search/retry?q=${encodeURIComponent(query)}&engine=${engine.id}`,
      );

      expect(res.status).toBe(200);
      expect(attemptsByEngine[engine.instance.name]).toBe(before + 1);
    });
  }

  test("an upstream server error is still retried", async () => {
    harness({
      engines: [answering("Broken", 503)],
      settings: { streamingAutoRetry: true, streamingMaxRetries: "2" },
    });
    await readEvents(await call(uniqueQuery("servererror")));

    expect(attemptsByEngine.Broken).toBe(3);
  });

  test("with auto-retry off an empty engine runs exactly once", async () => {
    harness({
      engines: [emptyThenFull("Flaky", 2)],
      settings: { streamingMaxRetries: "3" },
    });
    const events = await readEvents(await call(uniqueQuery("noretry")));

    expect(attemptsByEngine.Flaky).toBe(1);
    expect(events.filter((e) => e.event === "engine-retry")).toHaveLength(0);
  });
});

describe("GET /api/search/stream refusals behind proxies", () => {
  const TUNNEL_OPEN = "HTTP/1.1 200 Connection established\r\n\r\n";
  const closers: (() => void)[] = [];
  let knocks: string[] = [];
  let siteCounter = 0;

  beforeEach(() => {
    knocks = [];
  });

  afterEach(() => {
    for (const close of closers.splice(0)) close();
  });

  const proxyAnswering = async (label: string, ...statuses: number[]): Promise<string> => {
    let answered = 0;
    const server = createServer((socket) => {
      let tunnelled = false;
      socket.on("error", () => socket.destroy());
      socket.on("data", () => {
        if (!tunnelled) {
          tunnelled = true;
          socket.write(TUNNEL_OPEN);
          return;
        }
        const status = statuses[Math.min(answered++, statuses.length - 1)];
        knocks.push(label);
        socket.end(`HTTP/1.1 ${status} X\r\nContent-Length: 1\r\nConnection: close\r\n\r\nx`);
      });
    });
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    closers.push(() => server.close());
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  };

  const siteEngine = (name: string): EngineEntry => {
    const site = `http://site-${++siteCounter}.test/`;
    return {
      id: `${name.toLowerCase()}-engine`,
      instance: {
        name,
        executeSearch: async (_query, _page, _timeFilter, context) => {
          const res = await context!.fetch(site);
          context?.sentinel?.(res, name);
          return [makeResult(name, 1)];
        },
      },
    };
  };

  const settingsFor = (urls: string[], extra: Record<string, unknown> = {}): Record<string, unknown> => ({
    streamingAutoRetry: true,
    streamingMaxRetries: "5",
    proxyEnabled: "true",
    proxyUrls: urls.join("\n"),
    ...extra,
  });

  const statusOf = (events: SseEvent[]): string | undefined =>
    (events.find((e) => e.event === "engine-result")?.data.timing as { status?: string })?.status;

  for (const refusal of [429, 403]) {
    test(`a proxy answered with ${refusal} hands over to the ones not used yet`, async () => {
      const urls = [
        await proxyAnswering("a", refusal),
        await proxyAnswering("b", refusal),
        await proxyAnswering("c", 200),
      ];
      for (let i = 0; i < urls.length; i++) {
        knocks = [];
        harness({ engines: [siteEngine("Prox")], settings: settingsFor(urls) });
        const events = await readEvents(await call(uniqueQuery("failover")));

        expect(statusOf(events)).toBe("ok");
        expect(knocks.at(-1)).toBe("c");
        expect(new Set(knocks).size).toBe(knocks.length);
      }
    });
  }

  test("every refusing proxy is asked once", async () => {
    const urls = [await proxyAnswering("a", 429), await proxyAnswering("b", 429)];
    harness({ engines: [siteEngine("Refused")], settings: settingsFor(urls) });
    const events = await readEvents(await call(uniqueQuery("allrefuse")));

    expect(knocks.toSorted()).toEqual(["a", "b"]);
    expect(statusOf(events)).toBe("rate_limited");
  });

  const benchless: [string, Record<string, unknown>][] = [
    ["a zero cooldown", { proxyCooldownMinutes: "0" }],
    ["no cooldown triggers", { proxyCooldownMinutes: "10", proxyCooldownTriggers: "" }],
    ["a refusal that is not a trigger", { proxyCooldownMinutes: "10", proxyCooldownTriggers: "captcha" }],
  ];

  for (const [reason, cooldown] of benchless) {
    test(`${reason} lets a rotating gateway try again from its next exit`, async () => {
      harness({
        engines: [siteEngine("Gateway")],
        settings: settingsFor([await proxyAnswering("gateway", 429, 200)], cooldown),
      });
      const events = await readEvents(await call(uniqueQuery("gateway")));

      expect(knocks).toEqual(["gateway", "gateway"]);
      expect(statusOf(events)).toBe("ok");
    });
  }

  test("a benched proxy stays out while a used one that is not benched may go again", async () => {
    const urls = [await proxyAnswering("benched", 200), await proxyAnswering("free", 429, 200)];
    const engine = siteEngine("Mixed");
    const site = `site-${siteCounter}.test`;
    const settings = settingsFor(urls, { proxyCooldownTriggers: "captcha" });
    harness({ engines: [engine], settings });
    await strikeOut(rosterIdFor(urls[0]), site, "captcha");
    const events = await readEvents(await call(uniqueQuery("mixed")));

    expect(knocks).toEqual(["free", "free"]);
    expect(statusOf(events)).toBe("ok");
  });

  test("a transport that ignores proxies is asked once", async () => {
    const urls = [await proxyAnswering("a", 429), await proxyAnswering("b", 429)];
    mock.module(TRANSPORTS_MOD, () => ({
      ...transportsReal,
      resolveTransport: (name: string) => {
        const transport = transportsReal.resolveTransport(name);
        return {
          name: transport.name,
          available: () => true,
          fetch: transport.fetch.bind(transport),
          usesContextProxy: false,
        };
      },
    }));
    harness({ engines: [siteEngine("Stubborn")], settings: settingsFor(urls) });
    await readEvents(await call(uniqueQuery("ignoresproxies")));
    mock.module(TRANSPORTS_MOD, () => transportsReal);

    expect(knocks).toHaveLength(1);
  });

  test("a zero cooldown tries unused proxies first and stops at the retry limit", async () => {
    const urls = [await proxyAnswering("a", 429), await proxyAnswering("b", 429)];
    harness({
      engines: [siteEngine("Lineup")],
      settings: settingsFor(urls, { proxyCooldownMinutes: "0", streamingMaxRetries: "2" }),
    });
    await readEvents(await call(uniqueQuery("zerolimit")));

    expect(knocks.slice(0, 2).toSorted()).toEqual(["a", "b"]);
    expect(knocks).toHaveLength(3);
  });

  test("a zero cooldown without proxies still asks once", async () => {
    harness({
      engines: [answering("Direct", 429)],
      settings: settingsFor([], { proxyCooldownMinutes: "0" }),
    });
    await readEvents(await call(uniqueQuery("zerodirect")));

    expect(attemptsByEngine.Direct).toBe(1);
  });

  test("a single proxy is asked once", async () => {
    harness({
      engines: [siteEngine("Lonely")],
      settings: settingsFor([await proxyAnswering("a", 429)]),
    });
    await readEvents(await call(uniqueQuery("oneproxy")));

    expect(knocks).toEqual(["a"]);
  });

  test("the engine's own proxy list decides, not the instance list", async () => {
    const own = [await proxyAnswering("own-a", 429), await proxyAnswering("own-b", 429)];
    harness({
      engines: [siteEngine("Override")],
      settings: settingsFor([await proxyAnswering("shared", 200)]),
      engineSettings: { proxyOverrideEnabled: "true", proxyOverrideUrls: own.join("\n") },
    });
    await readEvents(await call(uniqueQuery("override")));

    expect(knocks.toSorted()).toEqual(["own-a", "own-b"]);
  });

  test("a cached refusal goes again once a fresh proxy is available, and only then", async () => {
    const engine = siteEngine("Cached");
    const refusing = await proxyAnswering("a", 429);
    const query = uniqueQuery("cachedrefusal");
    harness({ engines: [engine], settings: settingsFor([refusing]) });
    await readEvents(await call(query));
    await readEvents(await call(query));
    expect(knocks).toEqual(["a"]);

    harness({
      engines: [engine],
      settings: settingsFor([refusing, await proxyAnswering("b", 200)]),
    });
    const events = await readEvents(await call(query));

    expect(knocks).toEqual(["a", "b"]);
    expect(statusOf(events)).toBe("ok");
  });
});

describe("GET /api/search/stream failure isolation", () => {
  test("a failing indexer still ends the stream with done, timings and page total", async () => {
    harness({
      engines: [makeEngine("Alpha", 2, 4), makeEngine("Beta", 1, 4)],
      settings: { degoogIndexerEnabled: "true" },
      indexThrows: true,
    });
    const events = await readEvents(await call(uniqueQuery("indexer-down")));

    expect(events.map((e) => e.event)).toEqual(["engine-result", "engine-result", "done"]);
    const done = events.at(-1)!.data;
    expect(done.indexedUrls).toEqual([]);
    expect((done.engineTimings as unknown[]).length).toBe(2);
    expect(done.totalPages).toBe(4);
  });

  test("a wrap-up that throws after results were streamed still ends with done", async () => {
    harness({ engines: [makeEngine("Alpha", 2, 4)] });
    let mergeCalls = 0;
    mock.module(DOMAIN_RULES_MOD, () => ({
      ...domainRulesReal,
      applyMergedDomainRules: async (results: ScoredResult[]) => {
        if (++mergeCalls > 1) throw new Error("domain rules went away");
        return results;
      },
    }));
    const events = await readEvents(await call(uniqueQuery("wrapup-down")));

    expect(events.map((e) => e.event)).toEqual(["engine-result", "done"]);
    expect((events[0].data.results as ScoredResult[]).length).toBe(2);
    const done = events.at(-1)!.data;
    expect(done.indexedUrls).toEqual([]);
    expect((done.engineTimings as unknown[]).length).toBe(1);
    expect(done.totalPages).toBe(4);
  });
});

const nap = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

const sleepyEngine = (name: string, ms: number): EngineEntry => ({
  id: `${name.toLowerCase()}-engine`,
  instance: {
    name,
    executeSearch: async () => {
      await nap(ms);
      return [makeResult(name, 1)];
    },
  },
});

const emittingEngine = (name: string, emitAt: number[], returnAt: number): EngineEntry => ({
  id: `${name.toLowerCase()}-engine`,
  instance: {
    name,
    executeSearch: async (_query, _page, _timeFilter, context) => {
      let elapsed = 0;
      for (const [i, at] of emitAt.entries()) {
        await nap(at - elapsed);
        elapsed = at;
        context?.emit?.([makeResult(name, i + 1)], { expected: emitAt.length });
      }
      await nap(returnAt - elapsed);
      return [];
    },
  },
});

describe("GET /api/search/stream emitting engines", () => {
  test("results-settled fires once only emitting engines are left, before they finish", async () => {
    harness({
      engines: [
        emittingEngine("Emitter", [10, 120], 200),
        sleepyEngine("Steady", 60),
      ],
    });
    const events = await readEvents(await call(uniqueQuery("settled")));
    const trail = events.map((e) => (e.data.engine ? `${e.event}:${e.data.engine}` : e.event));

    expect(trail).toEqual([
      "engine-partial:Emitter",
      "engine-result:Steady",
      "results-settled",
      "engine-partial:Emitter",
      "engine-result:Emitter",
      "done",
    ]);
    const partials = events.filter((e) => e.event === "engine-partial");
    expect(partials.map((e) => [e.data.emitted, e.data.expected])).toEqual([[1, 2], [2, 2]]);
    expect(partials[0].data.id).toBe("emitter-engine");
  });

  test("an engine's emitted results stay in other frames while its final run is being rewritten", async () => {
    let emitterRewrites = 0;
    mock.module(DOMAIN_RULES_MOD, () => ({
      ...domainRulesReal,
      rewriteEngineRuns: async <T extends { name?: string }>(runs: T[]): Promise<T[]> => {
        if (runs.some((run) => run.name === "Emitter") && ++emitterRewrites === 2) await nap(60);
        return runs;
      },
    }));
    harness({
      engines: [
        {
          id: "emitter-engine",
          instance: {
            name: "Emitter",
            executeSearch: async (_query, _page, _timeFilter, context) => {
              await nap(10);
              context?.emit?.([makeResult("Emitter", 1), makeResult("Emitter", 2)]);
              await nap(20);
              return [makeResult("Emitter", 1), makeResult("Emitter", 2)];
            },
          },
        },
        sleepyEngine("Steady", 50),
      ],
    });
    const events = await readEvents(await call(uniqueQuery("swap-gap")));
    const steady = events.find((e) => e.event === "engine-result" && e.data.engine === "Steady")!;
    const urls = (steady.data.results as ScoredResult[]).map((r) => r.url);

    expect(emitterRewrites).toBe(2);
    expect(urls).toContain("https://emitter.test/1");
    expect(urls).toContain("https://emitter.test/2");
  });

  test("no results-settled when the emitting engine finishes before the others", async () => {
    harness({
      engines: [
        emittingEngine("Emitter", [10], 30),
        sleepyEngine("Steady", 90),
      ],
    });
    const events = await readEvents(await call(uniqueQuery("early-emitter")));

    expect(events.map((e) => e.event)).toEqual([
      "engine-partial",
      "engine-result",
      "engine-result",
      "done",
    ]);
  });
});

describe("GET /api/search/stream engines sharing a display name", () => {
  test("one engine settling does not drop the other's emitted results", async () => {
    const twin = (id: string, url: string, returnAt: number): EngineEntry => ({
      id,
      instance: {
        name: "Twin",
        executeSearch: async (_query, _page, _timeFilter, context) => {
          await nap(10);
          context?.emit?.([{ title: id, url, snippet: "", source: "Twin" }]);
          await nap(returnAt);
          return [];
        },
      },
    });
    harness({
      engines: [
        twin("twin-slow-engine", "https://slow.test/1", 150),
        twin("twin-fast-engine", "https://fast.test/1", 30),
      ],
    });
    const events = await readEvents(await call(uniqueQuery("twins")));
    const firstResult = events.find((e) => e.event === "engine-result")!;
    const urls = (firstResult.data.results as ScoredResult[]).map((r) => r.url);

    expect(urls).toContain("https://slow.test/1");
    expect(urls).toContain("https://fast.test/1");
  });
});

describe("GET /api/search/stream for later pages", () => {
  test("page 2 runs every engine on page 2 and streams the emitter's partials before done", async () => {
    const seenPages: Record<string, number | undefined> = {};
    const paged = (name: string, emits: boolean): EngineEntry => ({
      id: `${name.toLowerCase()}-engine`,
      instance: {
        name,
        executeSearch: async (_query, page, _timeFilter, context) => {
          seenPages[name] = page;
          if (emits) {
            await nap(10);
            context?.emit?.([makeResult(`${name}${page}`, 1)], { expected: 2 });
            await nap(60);
          }
          context?.pagination?.({ total: 5 });
          return [makeResult(`${name}${page}`, 1), makeResult(`${name}${page}`, 2)];
        },
      },
    });
    harness({ engines: [paged("Emitter", true), paged("Steady", false)] });
    const events = await readEvents(await call(uniqueQuery("paged"), "&page=2"));

    expect(seenPages).toEqual({ Emitter: 2, Steady: 2 });
    expect(events.map((e) => e.event)).toEqual([
      "engine-result",
      "engine-partial",
      "results-settled",
      "engine-result",
      "done",
    ]);
    const urls = (events.at(-2)?.data.results as ScoredResult[]).map((r) => r.url);
    expect(urls).toContain("https://emitter2.test/1");
    expect(urls).toContain("https://steady2.test/2");
    expect(events.at(-1)?.data.totalPages).toBe(5);
  });
});
