import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { initEngines, listEngineIds } from "../../src/server/extensions/engines/loader";
import { searchSingleEngine } from "../../src/server/search";
import { outgoingFetch } from "../../src/server/utils/net/outgoing";
import { clearRoster } from "../../src/server/utils/net/proxy-roster";
import { THREAT_LEVEL } from "../../src/server/utils/security/sentinel";
import { clearPluginSettingsCache, setSettings } from "../../src/server/utils/settings/plugin-settings";
import {
  clearServerSettingsCache,
  updateInstanceSettings,
} from "../../src/server/utils/settings/server-settings";

const ENV_KEYS = [
  "DEGOOG_ENGINES_DIR",
  "DEGOOG_PLUGIN_SETTINGS_FILE",
  "DEGOOG_SERVER_SETTINGS_FILE",
  "DEGOOG_PROXY_ENV_ALLOWLIST",
  "DEGOOG_TEST_BLANK_PROXY",
] as const;
const NO_VALID_PROXY = "Proxies are on, but the list has no valid proxy";
const BLANK_FROM_ENV = "${DEGOOG_TEST_BLANK_PROXY}";
const NOTHING_VALID = ["", " \n\n\t", "not a proxy\nhttp://\nftp://proxy.example:21", BLANK_FROM_ENV];
const prev = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));

let dir = "";
let hits = 0;

const site = Bun.serve({
  port: 0,
  fetch: () => {
    hits++;
    return new Response("ok");
  },
});

const _engineId = (name: string): string => listEngineIds().find((id) => id.includes(name))!;

const _writeEngine = async (name: string): Promise<void> => {
  await mkdir(join(dir, "engines", name), { recursive: true });
  await Bun.write(
    join(dir, "engines", name, "index.js"),
    `export const type = "web";
    export default class {
      name = "${name}";
      async executeSearch(query, page, time, ctx) {
        await ctx.fetch("${site.url.href}");
        return [{ title: "a", url: "https://a.test/", snippet: "", source: "${name}" }];
      }
    }`,
  );
};

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "degoog-empty-proxies-"));
  process.env.DEGOOG_ENGINES_DIR = join(dir, "engines");
  process.env.DEGOOG_PLUGIN_SETTINGS_FILE = join(dir, "plugin-settings.json");
  process.env.DEGOOG_SERVER_SETTINGS_FILE = join(dir, "server-settings.json");
  process.env.DEGOOG_PROXY_ENV_ALLOWLIST = "DEGOOG_TEST_BLANK_PROXY";
  process.env.DEGOOG_TEST_BLANK_PROXY = "  ";
  clearServerSettingsCache();
  clearPluginSettingsCache();
  clearRoster();
  await _writeEngine("follows");
  await _writeEngine("overrides");
  await initEngines(true);
  await setSettings(_engineId("overrides"), { proxyOverrideEnabled: "true", proxyOverrideUrls: "" });
});

beforeEach(() => {
  hits = 0;
});

afterAll(async () => {
  site.stop(true);
  for (const key of ENV_KEYS) {
    if (prev[key] === undefined) delete process.env[key];
    else process.env[key] = prev[key];
  }
  clearServerSettingsCache();
  clearPluginSettingsCache();
  clearRoster();
  await rm(dir, { recursive: true, force: true });
});

describe("proxies on without a valid proxy", () => {
  for (const transport of ["fetch", "curl", "curl-fallback"]) {
    test.each(NOTHING_VALID)(`${transport} sends nothing with the list %j`, async (proxyUrls) => {
      await updateInstanceSettings({ proxyEnabled: "true", proxyUrls });
      await expect(outgoingFetch(site.url.href, {}, transport)).rejects.toThrow(NO_VALID_PROXY);
      expect(hits).toBe(0);
    });
  }

  test("an override that only resolves to blanks does not count as empty on purpose", async () => {
    await updateInstanceSettings({ proxyEnabled: "false", proxyUrls: "" });
    const own = { proxyOverrideEnabled: true, proxyOverrideUrls: BLANK_FROM_ENV };
    await expect(outgoingFetch(site.url.href, {}, "curl", own)).rejects.toThrow(NO_VALID_PROXY);
    expect(hits).toBe(0);
  });

  test("one engine fails with the reason while another goes direct on purpose", async () => {
    await updateInstanceSettings({ proxyEnabled: "true", proxyUrls: "" });
    const [follows, overrides] = await Promise.all(
      ["follows", "overrides"].map((name) => searchSingleEngine(_engineId(name), "empty list")),
    );
    expect(follows.results).toEqual([]);
    expect(follows.timing).toMatchObject({ status: THREAT_LEVEL.NO_VALID_PROXY, errorReason: NO_VALID_PROXY });
    expect(overrides.results).toHaveLength(1);
    expect(hits).toBe(1);
  });

  test("a leftover list is ignored while proxies are off", async () => {
    await updateInstanceSettings({ proxyEnabled: "false", proxyUrls: "http://127.0.0.1:1" });
    expect((await outgoingFetch(site.url.href)).status).toBe(200);
  });
});
