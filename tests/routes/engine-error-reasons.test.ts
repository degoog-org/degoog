import { afterAll, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdir, mkdtemp, rename, rm } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { EngineRunReport } from "../../src/server/types/extension";
import type { SettingField } from "../../src/shared/settings/setting-field";
import type { EngineTiming } from "../../src/shared/search-types";
import { listEngines } from "../../src/server/extensions/engines/catalog";
import { initEngines } from "../../src/server/extensions/engines/loader";
import {
  getInterceptorBySettingsId,
  getInterceptorMeta,
  initInterceptors,
} from "../../src/server/extensions/interceptors/registry";
import { THREAT_LEVEL } from "../../src/server/utils/security/sentinel";
import { initServerKey } from "../../src/server/utils/security/server-key";
import {
  clearPluginSettingsCache,
  getSettings,
  setSettings,
} from "../../src/server/utils/settings/plugin-settings";
import {
  clearServerSettingsCache,
  updateInstanceSettings,
} from "../../src/server/utils/settings/server-settings";
import { logger } from "../../src/server/utils/logger";

const PASSWORD = "hunter2";
const HOST = "127.0.0.1";
const ENV_KEYS = [
  "DEGOOG_ENGINES_DIR",
  "DEGOOG_PLUGINS_DIR",
  "DEGOOG_PLUGIN_SETTINGS_FILE",
  "DEGOOG_SERVER_SETTINGS_FILE",
] as const;

const FAILURE = {
  PROXY: "proxy",
  TIMEOUT: "timeout",
  WRAPPED: "wrapped",
  WORDING: "session timeout php",
  ADDRESS: "address",
  CRASH: "crash",
  REFUSED: "refused",
  UNREADABLE: "unreadable",
  KEYS: "keys",
  SOURCE: "source",
} as const;

type Failure = (typeof FAILURE)[keyof typeof FAILURE];

const API_KEY = "Zq/7 x+é&9=Lm";
const PIN = "4711";
const OVERRIDE_PASSWORD = "p@ss for one engine";
const PROXY_USER = "homeserver";
const PUBLIC_ID = "public-client-id";
const REFUSAL_TEXT = "Wire upstream returned HTTP 429";

const reports: EngineRunReport[] = [];
const shared = globalThis as unknown as { __reports?: EngineRunReport[] };

const savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
let workDir = "";
let engineId = "";
let deadPort = 0;
let silentPort = 0;
let silent: net.Server;
let queries = 0;

const unusedPort = async (): Promise<number> => {
  const server = net.createServer();
  await new Promise<void>((resolve) => server.listen(0, HOST, resolve));
  const { port } = server.address() as net.AddressInfo;
  await new Promise<void>((resolve) => server.close(() => resolve()));
  return port;
};

const ask = (failure: Failure): string => `${failure} ${++queries}`;

const lastTiming = (events: string): EngineTiming => {
  const done = events.split("\n\n").find((chunk) => chunk.startsWith("event: done"));
  return JSON.parse(/^data: (.+)$/m.exec(done ?? "")?.[1] ?? "{}").engineTimings[0];
};

const get = async (path: string, module: "index" | "stream"): Promise<string> => {
  const router = (await import(`../../src/server/routes/search/${module}`)).default;
  return (await router.request(`http://localhost${path}`)).text();
};

const viaStream = (failure: Failure): Promise<string> =>
  get(`/api/search/stream?q=${encodeURIComponent(ask(failure))}&${engineId}=true`, "stream");

const viaJson = (failure: Failure): Promise<string> =>
  get(`/api/search?q=${encodeURIComponent(ask(failure))}&${engineId}=true`, "index");

const viaRetry = (failure: Failure): Promise<string> =>
  get(`/api/search/retry?q=${encodeURIComponent(ask(failure))}&engine=${engineId}`, "index");

beforeAll(async () => {
  workDir = await mkdtemp(join(tmpdir(), "degoog-reasons-"));
  process.env.DEGOOG_ENGINES_DIR = join(workDir, "engines");
  process.env.DEGOOG_PLUGINS_DIR = join(workDir, "plugins");
  process.env.DEGOOG_PLUGIN_SETTINGS_FILE = join(workDir, "plugin-settings.json");
  process.env.DEGOOG_SERVER_SETTINGS_FILE = join(workDir, "server-settings.json");
  shared.__reports = reports;
  clearPluginSettingsCache();
  clearServerSettingsCache();
  await initServerKey();
  deadPort = await unusedPort();
  silent = net.createServer();
  await new Promise<void>((resolve) => silent.listen(0, HOST, resolve));
  silentPort = (silent.address() as net.AddressInfo).port;
  await mkdir(join(workDir, "engines", "wire"), { recursive: true });
  await Bun.write(
    join(workDir, "engines", "wire", "index.js"),
    `export const type = "web";
    export default class {
      name = "Wire";
      settings = {};
      settingsSchema = [
        { key: "apiKey", label: "Key", type: "text", secret: true },
        { key: "code", label: "Code", type: "text", secret: true },
        { key: "pin", label: "Pin", type: "password" },
        { key: "client", label: "Client", type: "text" },
      ];
      configure(settings) { this.settings = settings; }
      async executeSearch(query, page, time, ctx) {
        const address = "http://keeper:${PASSWORD}@${HOST}:${deadPort}/find";
        const wait = () => fetch("http://${HOST}:${silentPort}/", { signal: AbortSignal.timeout(20) });
        if (query.startsWith("${FAILURE.TIMEOUT}")) return (await wait()).json();
        if (query.startsWith("${FAILURE.WRAPPED}")) {
          return wait().catch((cause) => { throw new Error("no answer from " + address, { cause }); });
        }
        if (query.startsWith("${FAILURE.WORDING}")) throw new Error("Too many redirects: " + address + "?q=" + query);
        if (query.startsWith("${FAILURE.ADDRESS}")) throw new Error("Too many redirects: " + address);
        if (query.startsWith("${FAILURE.UNREADABLE}")) {
          throw { [Symbol.for("nodejs.util.inspect.custom")]() { throw new Error("no looking"); } };
        }
        if (query.startsWith("${FAILURE.SOURCE}")) {
          const login = "http://keeper:${PASSWORD}@${HOST}/";
          throw new Error("nothing to hide");
        }
        if (query.startsWith("${FAILURE.KEYS}")) {
          const { apiKey, code, pin, client } = this.settings;
          const path = "http://${HOST}/v1/" + encodeURIComponent(apiKey) + "/find?q=a+cat&"
            + new URLSearchParams({ appid: apiKey, code, pin }) + "&page=2";
          const headers = { authorization: "Bearer ${PASSWORD}", client, other: "${OVERRIDE_PASSWORD}", from: "${PROXY_USER}" };
          throw Object.assign(new Error("Unable to connect as a visitor"), { path, headers });
        }
        if (query.startsWith("${FAILURE.CRASH}")) return query.nothing.here;
        if (query.startsWith("${FAILURE.REFUSED}")) ctx.sentinel({ ok: false, status: 429 }, "Wire");
        return (await ctx.fetch("http://${HOST}:${deadPort}/")).json();
      }
    }`,
  );
  await mkdir(join(workDir, "plugins", "watcher"), { recursive: true });
  await Bun.write(
    join(workDir, "plugins", "watcher", "index.js"),
    `export const interceptor = {
      name: "Watcher",
      description: "",
      intercept: async (query) => ({ query }),
      observe: (report) => { globalThis.__reports.push(report); },
    };`,
  );
  await updateInstanceSettings({
    proxyEnabled: "true",
    proxyUrls: `http://keeper:${PASSWORD}@${HOST}:${deadPort}`,
    streamingAutoRetry: "false",
  });
  await initEngines(true);
  await initInterceptors();
  engineId = (await listEngines()).find((e) => e.displayName === "Wire")!.id;
  await setSettings(engineId, {
    apiKey: API_KEY,
    code: "a",
    pin: PIN,
    client: PUBLIC_ID,
    proxyOverrideUrls: `http://${PROXY_USER}:${encodeURIComponent(OVERRIDE_PASSWORD)}@${HOST}:${deadPort}`,
  });
  await initEngines(true);
});

beforeEach(() => {
  reports.length = 0;
});

afterAll(async () => {
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  delete shared.__reports;
  silent.close();
  clearPluginSettingsCache();
  clearServerSettingsCache();
  await rm(workDir, { recursive: true, force: true });
});

describe("what a failing engine tells people", () => {
  const statuses: { failure: Failure; status: string }[] = [
    { failure: FAILURE.PROXY, status: THREAT_LEVEL.NETWORK },
    { failure: FAILURE.ADDRESS, status: THREAT_LEVEL.NETWORK },
    { failure: FAILURE.CRASH, status: THREAT_LEVEL.NETWORK },
    { failure: FAILURE.UNREADABLE, status: THREAT_LEVEL.NETWORK },
    { failure: FAILURE.TIMEOUT, status: THREAT_LEVEL.TIMEOUT },
    { failure: FAILURE.WRAPPED, status: THREAT_LEVEL.TIMEOUT },
    { failure: FAILURE.WORDING, status: THREAT_LEVEL.NETWORK },
  ];

  for (const { failure, status } of statuses) {
    test(`a ${failure} failure keeps its status and shows a fixed reason everywhere`, async () => {
      const stream = await viaStream(failure);
      const json = await viaJson(failure);
      const retry = await viaRetry(failure);
      const timings = [
        lastTiming(stream),
        JSON.parse(json).engineTimings[0] as EngineTiming,
        JSON.parse(retry).timing as EngineTiming,
      ];
      const told = [...timings, ...reports];

      expect(reports).toHaveLength(3);
      expect(told.map((t) => t.status)).toEqual(Array(6).fill(status));
      expect(new Set(told.map((t) => t.errorReason)).size).toBe(1);
      expect(told[0].errorReason).toBeTruthy();
      const everything = [stream, json, retry, JSON.stringify(reports)].join("\n");
      for (const detail of [HOST, PASSWORD, "keeper", "undefined"]) {
        expect(everything).not.toContain(detail);
      }
      for (const port of [deadPort, silentPort]) {
        expect(everything).not.toMatch(new RegExp(`\\b${port}\\b`));
      }
    });
  }

  test("a reason the engine wrote on purpose is passed on as it is", async () => {
    const timing = lastTiming(await viaStream(FAILURE.REFUSED));
    expect(timing).toMatchObject({
      status: THREAT_LEVEL.RATE_LIMITED,
      errorReason: REFUSAL_TEXT,
      httpStatus: 429,
    });
  });

  test("the log keeps the address of a failed request and drops the saved secrets in it", async () => {
    const warn = spyOn(logger, "warn");
    try {
      await viaJson(FAILURE.KEYS);
      const logged = Bun.inspect(warn.mock.calls, { depth: 10 });

      expect(logged).toContain(`http://${HOST}/v1/***/find?q=a+cat&appid=***&code=***&pin=***&page=2`);
      expect(logged).toContain("Bearer ***");
      expect(logged).toContain("Unable to connect as a visitor");
      expect(logged).toContain(PUBLIC_ID);
      expect(logged).toContain(PROXY_USER);
      const secrets = [API_KEY, encodeURIComponent(API_KEY), PIN, PASSWORD, OVERRIDE_PASSWORD];
      for (const secret of secrets) {
        expect(logged).not.toContain(secret);
      }
    } finally {
      warn.mockRestore();
    }
  });

  for (const [how, schema] of Object.entries({ "a hole in": [null], "no list as": {} })) {
    test(`a plugin with ${how} its settings schema changes nothing for an engine`, async () => {
      const { id } = (await getInterceptorMeta())[0];
      const plugin = getInterceptorBySettingsId(id)!;
      await setSettings(id, { apiKey: "something" });
      plugin.settingsSchema = schema as unknown as SettingField[];
      const warn = spyOn(logger, "warn");
      try {
        await viaJson(FAILURE.KEYS);
        const logged = Bun.inspect(warn.mock.calls, { depth: 10 });
        expect(logged).toContain("Unable to connect as a visitor");
        expect(logged).toContain("appid=***");
        expect(logged).not.toContain(PIN);
      } finally {
        plugin.settingsSchema = [];
        warn.mockRestore();
      }
    });
  }

  test("the saved secrets come from memory, not from disk for every error", async () => {
    const settings = join(workDir, "plugin-settings.json");
    await getSettings(engineId);
    const warn = spyOn(logger, "warn");
    await rename(settings, `${settings}.away`);
    try {
      await viaJson(FAILURE.KEYS);
      const logged = Bun.inspect(warn.mock.calls, { depth: 10 });
      expect(logged).toContain("appid=***");
      expect(logged).not.toContain(PIN);
    } finally {
      await rename(`${settings}.away`, settings);
      warn.mockRestore();
    }
  });

  test("the logged error carries no login from the engine's source lines", async () => {
    const warn = spyOn(logger, "warn");
    try {
      await viaJson(FAILURE.SOURCE);
      const logged = Bun.inspect(warn.mock.calls, { depth: 10 });
      expect(logged).toContain("nothing to hide");
      expect(logged).not.toContain(PASSWORD);
    } finally {
      warn.mockRestore();
    }
  });

  test("the log keeps the real cause and drops the login", async () => {
    const warn = spyOn(logger, "warn");
    try {
      await viaJson(FAILURE.PROXY);
      await viaJson(FAILURE.ADDRESS);
      const lines = warn.mock.calls
        .filter(([namespace]) => namespace === "engine")
        .map((call) => Bun.inspect(call, { depth: 10 }));

      expect(lines).toHaveLength(2);
      expect(lines[0]).toContain(`connect ECONNREFUSED ${HOST}:${deadPort}`);
      expect(lines[1]).toContain(`Too many redirects: http://***@${HOST}:${deadPort}/find`);
      expect(lines.join("\n")).not.toContain(PASSWORD);
    } finally {
      warn.mockRestore();
    }
  });
});
