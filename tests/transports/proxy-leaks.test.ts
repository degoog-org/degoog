import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdtemp, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { fetchViaCurl } from "../../src/server/extensions/transports/builtins/curl/curl-fetch";
import { CurlImpersonateTransport } from "../../src/server/extensions/transports/builtins/curl-impersonate";
import { impersonateFetch } from "../../src/server/utils/net/impersonate";
import { outgoingFetch } from "../../src/server/utils/net/outgoing";
import { clearRoster } from "../../src/server/utils/net/proxy-roster";
import {
  clearServerSettingsCache,
  updateInstanceSettings,
} from "../../src/server/utils/settings/server-settings";
import { socksSpy, type SocksSpy } from "../helpers/socks-spy";

const ENV_KEYS = ["DEGOOG_SERVER_SETTINGS_FILE", "NO_PROXY", "no_proxy"] as const;
const HIDDEN_HOST = "engine.invalid";
const hasImpersonate = await new CurlImpersonateTransport().available();
const transports = ["fetch", "curl", ...(hasImpersonate ? ["curl-impersonate"] : [])];

let dir: string;
let prev: Record<string, string | undefined>;
let proxy: SocksSpy;
let hits = 0;

const site = Bun.serve({
  port: 0,
  fetch: () => {
    hits++;
    return new Response("blocked", { status: 403 });
  },
});

const _useProxies = (proxyUrls: string): Promise<unknown> =>
  updateInstanceSettings({ proxyEnabled: "true", proxyUrls });

beforeEach(async () => {
  prev = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  dir = await mkdtemp(join(tmpdir(), "degoog-proxy-leaks-"));
  process.env.DEGOOG_SERVER_SETTINGS_FILE = join(dir, "server-settings.json");
  clearServerSettingsCache();
  clearRoster();
  proxy = await socksSpy();
  hits = 0;
});

afterEach(async () => {
  proxy.close();
  for (const key of ENV_KEYS) {
    if (prev[key] === undefined) delete process.env[key];
    else process.env[key] = prev[key];
  }
  clearServerSettingsCache();
  clearRoster();
  await rm(dir, { recursive: true, force: true });
});

describe("a chosen proxy sees every request", () => {
  for (const transport of transports) {
    test.each(["socks5", "socks4", "socks"])(`${transport} hands a %s proxy the host name`, async (scheme) => {
      await _useProxies(`${scheme}://127.0.0.1:${proxy.port}`);
      await expect(outgoingFetch(`http://${HIDDEN_HOST}/`, {}, transport)).rejects.toThrow();
      expect(proxy.asked.length).toBeGreaterThan(0);
      expect(new Set(proxy.asked)).toEqual(new Set([HIDDEN_HOST]));
    });
  }

  test.each(["NO_PROXY", "no_proxy"])("an inherited %s does not send curl around the proxy", async (name) => {
    process.env[name] = "*";
    await _useProxies(`socks5h://127.0.0.1:${proxy.port}`);
    await expect(outgoingFetch(site.url.href, {}, "curl")).rejects.toThrow();
    expect(proxy.asked).toHaveLength(1);
    expect(hits).toBe(0);
  });

  test("a proxy that is only spaces fails instead of going direct", async () => {
    await expect(fetchViaCurl(site.url.href, {}, " ")).rejects.toThrow();
    if (hasImpersonate) {
      const blank = { url: site.url.href, egressKey: "blank", proxyUrl: " " };
      await expect(impersonateFetch(blank)).rejects.toThrow();
    }
    expect(hits).toBe(0);
  });

  test("a rejected socks proxy keeps its password out of the error", async () => {
    const err = await fetchViaCurl(site.url.href, {}, "socks5://alice:s3cret@bad host:1").catch(String);
    expect(err).toContain("***");
    expect(err).not.toContain("s3cret");
    expect(hits).toBe(0);
  });
});
