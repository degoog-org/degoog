import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "fs/promises";
import net from "node:net";
import { tmpdir } from "os";
import { join } from "path";
import { fetchViaCurl } from "../../src/server/extensions/transports/builtins/curl/curl-fetch";
import { CurlImpersonateTransport } from "../../src/server/extensions/transports/builtins/curl-impersonate";
import { initTransports } from "../../src/server/extensions/transports/registry";
import { dropStrayNoProxy } from "../../src/server/utils/net/curl-proxy";
import { impersonateAvailable, impersonateFetch } from "../../src/server/utils/net/impersonate";
import { outgoingFetch } from "../../src/server/utils/net/outgoing";
import { clearRoster } from "../../src/server/utils/net/proxy-roster";
import {
  clearServerSettingsCache,
  updateInstanceSettings,
} from "../../src/server/utils/settings/server-settings";
import { socksSpy, type SocksSpy } from "../helpers/socks-spy";

const ENV_KEYS = [
  "DEGOOG_SERVER_SETTINGS_FILE",
  "DEGOOG_TRANSPORTS_DIR",
  "NO_PROXY",
  "no_proxy",
] as const;
const HIDDEN_HOST = "engine.invalid";
const hasImpersonate = await new CurlImpersonateTransport().available();
const hasLibrary = await impersonateAvailable();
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

  test.each(["fetch", "curl"])("%s uses a proxy written as host and port only", async (transport) => {
    let reached = 0;
    const http = net.createServer((sock) => {
      reached++;
      sock.on("error", () => {}).destroy();
    });
    await new Promise<void>((resolve) => http.listen(0, "127.0.0.1", resolve));
    await _useProxies(`127.0.0.1:${(http.address() as net.AddressInfo).port}/`);
    await expect(outgoingFetch(site.url.href, {}, transport)).rejects.toThrow();
    http.close();
    expect(reached).toBeGreaterThan(0);
    expect(hits).toBe(0);
  });

  test.skipIf(!hasLibrary)("an extension that passes an empty proxy still gets the chosen one", async () => {
    const transportsDir = join(dir, "transports");
    await mkdir(join(transportsDir, "blank"), { recursive: true });
    await Bun.write(
      join(transportsDir, "blank", "index.js"),
      `export default {
        name: "blank",
        available: () => true,
        fetch: async (url, _, ctx) => (await ctx.impersonate({ url, proxyUrl: "" })).response,
      };`,
    );
    process.env.DEGOOG_TRANSPORTS_DIR = transportsDir;
    await initTransports(true);
    await _useProxies(`socks5://127.0.0.1:${proxy.port}`);
    await expect(outgoingFetch(site.url.href, {}, "blank-transport")).rejects.toThrow();
    await rm(transportsDir, { recursive: true });
    await initTransports(true);
    expect(proxy.asked.length).toBeGreaterThan(0);
    expect(hits).toBe(0);
  });

  test("a rejected socks proxy keeps its password out of the error", async () => {
    const err = await fetchViaCurl(site.url.href, {}, "socks5://alice:s3cret@bad host:1").catch(String);
    expect(err).toContain("***");
    expect(err).not.toContain("s3cret");
    expect(hits).toBe(0);
  });

  test("fetch never sends the login to an https proxy that isn't encrypted", async () => {
    const heard: string[] = [];
    const plain = net.createServer((sock) => {
      sock.on("error", () => {});
      sock.on("data", (data) => {
        heard.push(data.toString("latin1"));
        sock.end("HTTP/1.1 400 Bad Request\r\n\r\n");
      });
    });
    await new Promise<void>((resolve) => plain.listen(0, "127.0.0.1", resolve));
    await _useProxies(`https://alice:s3cret@127.0.0.1:${(plain.address() as net.AddressInfo).port}`);
    await expect(outgoingFetch(site.url.href, {}, "fetch")).rejects.toThrow("http://");
    plain.close();
    expect(heard.length).toBeGreaterThan(0);
    expect(heard.join("")).not.toMatch(/CONNECT|Proxy-Authorization/);
    expect(hits).toBe(0);
  });

  test.each([
    ["socks5", "socks5h"],
    ["socks4", "socks4a"],
    ["socks", "socks5h"],
    ["http", "http"],
  ])("an extension transport handed a %s proxy is told to use %s", async (given, told) => {
    const transportsDir = join(dir, "transports");
    await mkdir(join(transportsDir, "nosy"), { recursive: true });
    await Bun.write(
      join(transportsDir, "nosy", "index.js"),
      `export default { name: "nosy", available: () => true, fetch: async (_, __, ctx) => new Response(ctx.proxyUrl) };`,
    );
    process.env.DEGOOG_TRANSPORTS_DIR = transportsDir;
    await initTransports(true);
    await _useProxies(`${given}://127.0.0.1:${proxy.port}`);
    const res = await outgoingFetch(`http://${HIDDEN_HOST}/`, {}, "nosy-transport");
    expect(await res.text()).toBe(`${told}://127.0.0.1:${proxy.port}`);
    await rm(transportsDir, { recursive: true });
    await initTransports(true);
  });

  test("a NO_PROXY left over in the environment is dropped, unless it belongs to an environment proxy", () => {
    const stray: Record<string, string | undefined> = { NO_PROXY: "*", no_proxy: "*" };
    dropStrayNoProxy(stray);
    expect(stray).toEqual({});
    const wanted = { NO_PROXY: "nas.lan", HTTPS_PROXY: "http://proxy:1" };
    dropStrayNoProxy(wanted);
    expect(wanted.NO_PROXY).toBe("nas.lan");
  });
});
