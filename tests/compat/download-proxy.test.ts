import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { installFourGet } from "../../src/server/extensions/compatibility-layer/fourget/install";
import {
  installSearx,
  pullSearxTraits,
} from "../../src/server/extensions/compatibility-layer/searx/install";
import { clearRoster } from "../../src/server/utils/net/proxy-roster";
import {
  clearServerSettingsCache,
  updateInstanceSettings,
} from "../../src/server/utils/settings/server-settings";
import { socksSpy, type SocksSpy } from "../helpers/socks-spy";

const ENV_KEYS = [
  "DEGOOG_SERVER_SETTINGS_FILE",
  "DEGOOG_SEARX_ENGINES_DIR",
  "DEGOOG_FOURGET_DIR",
] as const;
const GITHUB = "raw.githubusercontent.com";
const realFetch = globalThis.fetch;
const downloads = [
  { what: "a SearXNG engine", host: GITHUB, run: () => installSearx("mojeek") },
  { what: "the SearXNG traits", host: GITHUB, run: () => pullSearxTraits(["mojeek"]) },
  { what: "a 4get scraper", host: "git.lolcat.ca", run: () => installFourGet("mojeek") },
];

let dir: string;
let prev: Record<string, string | undefined>;
let proxy: SocksSpy;
let direct: string[];

const _settings = (proxyStoreEnabled: string, proxyUrls: string): Promise<unknown> =>
  updateInstanceSettings({ proxyEnabled: "true", proxyStoreEnabled, proxyUrls });

beforeEach(async () => {
  prev = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  dir = await mkdtemp(join(tmpdir(), "degoog-download-proxy-"));
  process.env.DEGOOG_SERVER_SETTINGS_FILE = join(dir, "server-settings.json");
  process.env.DEGOOG_SEARX_ENGINES_DIR = join(dir, "searx");
  process.env.DEGOOG_FOURGET_DIR = join(dir, "4get");
  clearServerSettingsCache();
  clearRoster();
  proxy = await socksSpy();
  direct = [];
  globalThis.fetch = (async (input: RequestInfo | URL) => {
    direct.push(new URL(String(input)).hostname);
    return new Response("nope", { status: 404 });
  }) as typeof fetch;
});

afterEach(async () => {
  globalThis.fetch = realFetch;
  proxy.close();
  for (const key of ENV_KEYS) {
    if (prev[key] === undefined) delete process.env[key];
    else process.env[key] = prev[key];
  }
  clearServerSettingsCache();
  clearRoster();
  await rm(dir, { recursive: true, force: true });
});

describe.each(downloads)("downloading $what", ({ host, run }) => {
  test("goes through the proxy when the store does", async () => {
    await _settings("true", `socks5://127.0.0.1:${proxy.port}`);
    await run().catch(() => {});
    expect(proxy.asked).toEqual([host]);
    expect(direct).toEqual([]);
  });

  test("goes direct while the store switch is off", async () => {
    await _settings("false", `socks5://127.0.0.1:${proxy.port}`);
    await run().catch(() => {});
    expect(proxy.asked).toEqual([]);
    expect(direct).toEqual([host]);
  });

  test("contacts nobody when the store uses proxies and the list is empty", async () => {
    await _settings("true", "");
    await run().catch(() => {});
    expect(direct).toEqual([]);
  });
});
