import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "node:fs/promises";
import net from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import {
  getAutocompleteExtensionMeta,
  getSuggestionsFromProviders,
  initAutocomplete,
} from "../../src/server/extensions/autocomplete/registry";
import { buildProviderContext } from "../../src/server/extensions/autocomplete/context";
import { autocompleteCache } from "../../src/server/utils/cache/cache";
import { logger } from "../../src/server/utils/logger";
import { closeIdleConnections } from "../../src/server/utils/net/raw-http";
import {
  clearPluginSettingsCache,
  setSettings,
} from "../../src/server/utils/settings/plugin-settings";
import {
  clearServerSettingsCache,
  updateInstanceSettings,
} from "../../src/server/utils/settings/server-settings";

const PROVIDER_ID = "lookout-autocomplete";
const SECRETIVE_ID = "vault-autocomplete";
const ALLOWED_HOST = "localhost";
const PASSWORD = "hunter2";
const ENV_KEYS = [
  "DEGOOG_AUTOCOMPLETE_DIR",
  "DEGOOG_PLUGIN_SETTINGS_FILE",
  "DEGOOG_SERVER_SETTINGS_FILE",
  "DEGOOG_OUTGOING_ALLOWED_HOSTS",
] as const;

interface TestProxy {
  url: string;
  hits: string[];
  close: () => void;
}

const savedEnv = Object.fromEntries(ENV_KEYS.map((key) => [key, process.env[key]]));
let workDir = "";
let target: ReturnType<typeof Bun.serve>;
let targetHits = 0;
let globalProxy: TestProxy;
let ownProxy: TestProxy;

const startProxy = async (): Promise<TestProxy> => {
  const hits: string[] = [];
  const server = net.createServer((client) => {
    client.on("error", () => {});
    client.once("data", (chunk) => {
      const line = chunk.toString("latin1").split("\r\n")[0];
      const match = line.match(/^CONNECT (.+):(\d+) HTTP/);
      if (!match) return client.destroy();
      hits.push(line);
      const upstream = net.connect(Number(match[2]), match[1], () => {
        client.write("HTTP/1.1 200 Connection Established\r\n\r\n");
        client.pipe(upstream);
        upstream.pipe(client);
      });
      upstream.on("error", () => client.destroy());
    });
  });
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  const { port } = server.address() as net.AddressInfo;
  return { url: `http://127.0.0.1:${port}`, hits, close: () => server.close() };
};

const override = (urls: string, enabled = "true"): Promise<void> =>
  setSettings(PROVIDER_ID, { proxyOverrideEnabled: enabled, proxyOverrideUrls: urls });

const suggest = async (query: string): Promise<string[]> =>
  (await getSuggestionsFromProviders(query)).map((s) => s.text);

const routes = (): { global: number; own: number; target: number } => ({
  global: globalProxy.hits.length,
  own: ownProxy.hits.length,
  target: targetHits,
});

beforeAll(async () => {
  workDir = await mkdtemp(join(tmpdir(), "degoog-ac-proxy-"));
  process.env.DEGOOG_AUTOCOMPLETE_DIR = join(workDir, "autocomplete");
  process.env.DEGOOG_PLUGIN_SETTINGS_FILE = join(workDir, "plugin-settings.json");
  process.env.DEGOOG_SERVER_SETTINGS_FILE = join(workDir, "server-settings.json");
  process.env.DEGOOG_OUTGOING_ALLOWED_HOSTS = ALLOWED_HOST;
  clearPluginSettingsCache();
  clearServerSettingsCache();
  target = Bun.serve({
    port: 0,
    fetch: () => {
      targetHits++;
      return Response.json(["from upstream"]);
    },
  });
  globalProxy = await startProxy();
  ownProxy = await startProxy();
  await mkdir(join(workDir, "autocomplete", "lookout"), { recursive: true });
  await Bun.write(
    join(workDir, "autocomplete", "lookout", "index.js"),
    `export default {
      name: "Lookout",
      getSuggestions: async (query, ctx) => {
        const host = query.startsWith("elsewhere") ? "127.0.0.1" : "${ALLOWED_HOST}";
        return (await ctx.fetch("http://" + host + ":${target.port}/")).json();
      },
    };`,
  );
  await mkdir(join(workDir, "autocomplete", "vault"), { recursive: true });
  await Bun.write(
    join(workDir, "autocomplete", "vault", "index.js"),
    `export default {
      name: "Vault",
      settingsSchema: ["proxyOverrideEnabled", "proxyOverrideUrls"].map((key) => ({
        key, label: key, type: "text", secret: true,
      })),
      getSuggestions: async () => [],
    };`,
  );
  await initAutocomplete();
});

beforeEach(async () => {
  await autocompleteCache.clear();
  await updateInstanceSettings({ proxyEnabled: "true", proxyUrls: globalProxy.url });
  await override("", "false");
  closeIdleConnections();
  globalProxy.hits.length = 0;
  ownProxy.hits.length = 0;
  targetHits = 0;
});

afterEach(() => closeIdleConnections());

afterAll(async () => {
  target.stop(true);
  globalProxy.close();
  ownProxy.close();
  for (const key of ENV_KEYS) {
    if (savedEnv[key] === undefined) delete process.env[key];
    else process.env[key] = savedEnv[key];
  }
  clearPluginSettingsCache();
  clearServerSettingsCache();
  await rm(workDir, { recursive: true, force: true });
});

describe("autocomplete proxy override", () => {
  test("off keeps using the global proxy, even with a list saved", async () => {
    await override(ownProxy.url, "false");
    expect(await suggest("off")).toEqual(["from upstream"]);
    expect(routes()).toEqual({ global: 1, own: 0, target: 1 });
  });

  test("on with a list uses that list", async () => {
    await override(ownProxy.url);
    expect(await suggest("own list")).toEqual(["from upstream"]);
    expect(routes()).toEqual({ global: 0, own: 1, target: 1 });
  });

  test("on with an empty list connects directly", async () => {
    await override("");
    expect(await suggest("direct")).toEqual(["from upstream"]);
    expect(routes()).toEqual({ global: 0, own: 0, target: 1 });
  });

  test("a saved change applies to a context that already exists", async () => {
    const ctx = await buildProviderContext(PROVIDER_ID);
    const url = `http://${ALLOWED_HOST}:${target.port}/`;
    await (await ctx.fetch(url)).text();
    expect(routes()).toEqual({ global: 1, own: 0, target: 1 });
    await override(ownProxy.url);
    await (await ctx.fetch(url)).text();
    expect(routes()).toEqual({ global: 1, own: 1, target: 2 });
  });

  test("the outgoing host allowlist still blocks with the override on", async () => {
    for (const urls of ["", ownProxy.url]) {
      await override(urls);
      expect(await suggest(`elsewhere ${urls}`)).toEqual([]);
    }
    expect(routes()).toEqual({ global: 0, own: 0, target: 0 });
  });

  test("a bad proxy fails without going direct or logging the credentials", async () => {
    expect(Bun.which("curl")).not.toBeNull();
    const warn = spyOn(logger, "warn");
    const debug = spyOn(logger, "debug");
    try {
      const bad = [
        `http://user:${PASSWORD}@bad host:1`,
        `socks5://user:${PASSWORD}@bad host:1`,
        `user:${PASSWORD}@127.0.0.1:1`,
        `http://user:${PASSWORD}@127.0.0.1:1`,
      ];
      for (const outgoingTransport of ["fetch", "curl"]) {
        for (const urls of bad) {
          await setSettings(PROVIDER_ID, {
            outgoingTransport,
            proxyOverrideEnabled: "true",
            proxyOverrideUrls: urls,
          });
          expect(await suggest(`bad ${outgoingTransport} ${bad.indexOf(urls)}`)).toEqual([]);
        }
      }
      expect(routes()).toEqual({ global: 0, own: 0, target: 0 });
      expect(warn).toHaveBeenCalledTimes(bad.length * 2);
      expect(Bun.inspect([warn.mock.calls, debug.mock.calls], { depth: 10 })).not.toContain(PASSWORD);
    } finally {
      warn.mockRestore();
      debug.mockRestore();
      await setSettings(PROVIDER_ID, { outgoingTransport: "fetch" });
    }
  });

  test("a login that spills past the host is refused before anything connects", async () => {
    const warn = spyOn(logger, "warn");
    const own = new URL(ownProxy.url).host;
    const spilled = [
      `http://user:pa@${own}/${PASSWORD}@proxy.example:1`,
      `http://user:pa@${own}?${PASSWORD}@proxy.example:1`,
      `http://user:pa@${own}#${PASSWORD}@proxy.example:1`,
      `socks5://user:pa@${own}/${PASSWORD}@proxy.example:1`,
      `user:pa@${own}/${PASSWORD}@proxy.example:1`,
    ];
    try {
      for (const outgoingTransport of ["fetch", "curl"]) {
        for (const [i, proxyOverrideUrls] of spilled.entries()) {
          await setSettings(PROVIDER_ID, {
            outgoingTransport,
            proxyOverrideEnabled: "true",
            proxyOverrideUrls,
          });
          expect(await suggest(`spilled ${outgoingTransport} ${i}`)).toEqual([]);
        }
      }
      expect(routes()).toEqual({ global: 0, own: 0, target: 0 });
      const reasons = warn.mock.calls.map((call) => (call[2] as Error).message);
      expect(reasons).toEqual(Array(spilled.length * 2).fill("Proxy URL is not valid"));
    } finally {
      warn.mockRestore();
      await setSettings(PROVIDER_ID, { outgoingTransport: "fetch" });
    }
  });

  test("the settings offer both fields and warn about the server's IP", async () => {
    const meta = (await getAutocompleteExtensionMeta()).find((m) => m.id === PROVIDER_ID)!;
    const fields = meta.settingsSchema.filter((f) => f.key.startsWith("proxyOverride"));
    expect(fields.map((f) => [f.key, f.default])).toEqual([
      ["proxyOverrideEnabled", "false"],
      ["proxyOverrideUrls", ""],
    ]);
    expect(fields.map((f) => f.description).join(" ")).toContain("server's own IP");
  });

  test("a list the provider declared secret stays masked, and its toggle stays readable", async () => {
    await setSettings(SECRETIVE_ID, {
      proxyOverrideEnabled: "true",
      proxyOverrideUrls: `http://user:${PASSWORD}@proxy.example:8080`,
    });
    const meta = (await getAutocompleteExtensionMeta()).find((m) => m.id === SECRETIVE_ID)!;
    expect(meta.settings).toEqual({ proxyOverrideEnabled: "true", proxyOverrideUrls: "__SET__" });
  });
});
