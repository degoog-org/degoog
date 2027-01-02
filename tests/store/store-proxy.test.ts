import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm } from "fs/promises";
import net from "node:net";
import { tmpdir } from "os";
import { join } from "path";
import { cloneRepo, fetchRef, hasNewCommit } from "../../src/server/extensions/store/git";
import { clearRoster } from "../../src/server/utils/net/proxy-roster";
import {
  clearServerSettingsCache,
  updateInstanceSettings,
} from "../../src/server/utils/settings/server-settings";

const ENV_KEYS = [
  "DEGOOG_DATA_DIR",
  "DEGOOG_SERVER_SETTINGS_FILE",
  "DEGOOG_BETA_STORE",
  "GIT_CONFIG_GLOBAL",
  "NO_PROXY",
  "no_proxy",
] as const;
const UNRESOLVABLE = "https://store.invalid/acme/extensions.git";
const SSH_UNRESOLVABLE = "ssh://git@store.invalid/acme/extensions.git";
const TUNNEL = "CONNECT store.invalid:443 HTTP/1.1";
const _gitQuotesRejectedProxy = Bun.spawnSync(["git", "ls-remote", UNRESOLVABLE], {
  env: {
    ...process.env,
    GIT_CONFIG_COUNT: "1",
    GIT_CONFIG_KEY_0: "http.proxy",
    GIT_CONFIG_VALUE_0: "http://probe@127.0.0.1:9/path",
    GIT_TERMINAL_PROMPT: "0",
  },
})
  .stderr.toString()
  .includes("Invalid proxy URL");

type Seen = { tunnel?: string; tunnels?: number };

const servers: net.Server[] = [];
let dir: string;
let prev: Record<string, string | undefined>;

const _git = (cwd: string, ...args: string[]): void => {
  const r = Bun.spawnSync(["git", ...args], { cwd });
  if (r.exitCode !== 0) throw new Error(r.stderr.toString());
};

const _listen = async (server: net.Server): Promise<number> => {
  servers.push(server);
  await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
  return (server.address() as net.AddressInfo).port;
};

const _connectProxy = async (): Promise<{ url: string; seen: Seen }> => {
  const seen: Seen = {};
  const port = await _listen(
    net.createServer((sock) => {
      let buf = "";
      sock.on("data", (chunk: Buffer) => {
        buf += chunk.toString("latin1");
        if (!buf.includes("\r\n\r\n")) return;
        seen.tunnel ??= buf.split("\r\n")[0];
        seen.tunnels = (seen.tunnels ?? 0) + 1;
        sock.end("HTTP/1.1 502 Bad Gateway\r\n\r\n");
      });
    }),
  );
  return { url: `http://127.0.0.1:${port}`, seen };
};

const _socks5Proxy = async (scheme: string): Promise<{ url: string; seen: Seen }> => {
  const seen: Seen = {};
  const port = await _listen(
    net.createServer((sock) => {
      let buf = Buffer.alloc(0);
      let greeted = false;
      sock.on("data", (chunk: Buffer) => {
        buf = Buffer.concat([buf, chunk]);
        if (!greeted) {
          if (buf.length < 2 || buf.length < 2 + buf[1]) return;
          buf = buf.subarray(2 + buf[1]);
          greeted = true;
          sock.write(Buffer.from([5, 0]));
        }
        if (buf.length < 5) return;
        const named = buf[3] === 3;
        const end = named ? 5 + buf[4] : 8;
        if (buf.length < end + 2) return;
        const host = named ? buf.subarray(5, end).toString() : [...buf.subarray(4, 8)].join(".");
        seen.tunnel ??= `${host}:${buf.readUInt16BE(end)}`;
        sock.end(Buffer.from([5, 1, 0, 1, 0, 0, 0, 0, 0, 0]));
      });
    }),
  );
  return { url: `${scheme}://127.0.0.1:${port}`, seen };
};

const _useProxy = async (url: string, enabled = "true"): Promise<void> => {
  await updateInstanceSettings({ proxyEnabled: enabled, proxyUrls: url, proxyStoreEnabled: "true" });
};

const _originRepo = (): string => {
  const repo = join(dir, "store", "repo");
  _git(dir, "init", "-q", repo);
  _git(repo, "remote", "add", "origin", UNRESOLVABLE);
  return repo;
};

beforeEach(async () => {
  prev = Object.fromEntries(ENV_KEYS.map((k) => [k, process.env[k]]));
  dir = await mkdtemp(join(tmpdir(), "degoog-store-proxy-"));
  process.env.DEGOOG_DATA_DIR = dir;
  process.env.DEGOOG_SERVER_SETTINGS_FILE = join(dir, "server-settings.json");
  await mkdir(join(dir, "store"), { recursive: true });
  clearServerSettingsCache();
  clearRoster();
});

afterEach(async () => {
  for (const s of servers.splice(0)) s.close();
  for (const key of ENV_KEYS) {
    if (prev[key] === undefined) delete process.env[key];
    else process.env[key] = prev[key];
  }
  clearServerSettingsCache();
  clearRoster();
  await rm(dir, { recursive: true, force: true });
});

describe("store git and the instance proxy", () => {
  test("a clone tunnels through the http proxy instead of resolving the host itself", async () => {
    const proxy = await _connectProxy();
    await _useProxy(proxy.url);
    await expect(cloneRepo(UNRESOLVABLE, join(dir, "store", "clone"))).rejects.toThrow();
    expect(proxy.seen.tunnel).toBe(TUNNEL);
  });

  test.each(["socks5", "socks"])("a %s proxy is handed the host name to resolve", async (scheme) => {
    const proxy = await _socks5Proxy(scheme);
    await _useProxy(proxy.url);
    await expect(cloneRepo(UNRESOLVABLE, join(dir, "store", "clone"))).rejects.toThrow();
    expect(proxy.seen.tunnel).toBe("store.invalid:443");
  });

  test("a check for new commits asks through the proxy too", async () => {
    const proxy = await _connectProxy();
    await _useProxy(proxy.url);
    expect(await hasNewCommit(_originRepo(), "main")).toBe(false);
    expect(proxy.seen.tunnel).toBe(TUNNEL);
  });

  test("a refresh fetches through the proxy too", async () => {
    const proxy = await _connectProxy();
    await _useProxy(proxy.url);
    expect((await fetchRef(_originRepo(), "main")).ok).toBe(false);
    expect(proxy.seen.tunnel).toBe(TUNNEL);
  });

  test("an inherited NO_PROXY does not route around the proxy", async () => {
    const proxy = await _connectProxy();
    await _useProxy(proxy.url);
    process.env.NO_PROXY = "store.invalid";
    process.env.no_proxy = "*";
    await expect(cloneRepo(UNRESOLVABLE, join(dir, "store", "clone"))).rejects.toThrow();
    expect(proxy.seen.tunnel).toBe(TUNNEL);
  });

  test("a URL-specific proxy in the global git config does not route the beta probe around the proxy", async () => {
    const proxy = await _connectProxy();
    await _useProxy(proxy.url);
    const globalConfig = join(dir, "gitconfig");
    await Bun.write(globalConfig, '[http "https://store.invalid/"]\n\tproxy =\n');
    process.env.GIT_CONFIG_GLOBAL = globalConfig;
    process.env.DEGOOG_BETA_STORE = "1";
    await expect(cloneRepo(UNRESOLVABLE, join(dir, "store", "clone"))).rejects.toThrow();
    expect(proxy.seen.tunnel).toBe(TUNNEL);
    expect(proxy.seen.tunnels).toBe(2);
  });

  test("a remote.origin.proxy left in a clone does not override the proxy", async () => {
    const proxy = await _connectProxy();
    await _useProxy(proxy.url);
    const repo = _originRepo();
    _git(repo, "config", "remote.origin.proxy", "");
    expect((await fetchRef(repo, "main")).ok).toBe(false);
    expect(proxy.seen.tunnel).toBe(TUNNEL);
  });

  describe.skipIf(!_gitQuotesRejectedProxy)("when git quotes a rejected proxy URL", () => {
    test.each(["s3cret", "it's-s3cret", 'say-"s3cret"', "p@ss-s3cret"])("the password %s stays out of the error", async (password) => {
      await _useProxy(`http://alice:${password}@127.0.0.1:9/path`);
      const err = String(await cloneRepo(UNRESOLVABLE, join(dir, "store", "clone")).catch((e: Error) => e));
      expect(err).toContain("Invalid proxy URL 'http://***@127.0.0.1:9/path'");
      expect(err).not.toContain(password);
      expect(err).not.toContain("alice");
    });
  });

  test.each([
    ["by default", {}],
    ["with the store switch off", { proxyStoreEnabled: "false" }],
  ])("proxies for search leave the store direct %s", async (_when, store) => {
    const proxy = await _connectProxy();
    await updateInstanceSettings({ proxyEnabled: "true", proxyUrls: proxy.url, ...store });
    await expect(cloneRepo(UNRESOLVABLE, join(dir, "store", "clone"))).rejects.toThrow();
    expect(proxy.seen.tunnel).toBeUndefined();
  });

  test.each([SSH_UNRESOLVABLE, "git@store.invalid:acme/extensions.git"])("an ssh repo %s is refused instead of going around the proxy", async (url) => {
    const proxy = await _connectProxy();
    await _useProxy(proxy.url);
    await expect(cloneRepo(url, join(dir, "store", "clone"))).rejects.toThrow("Add it with its https URL instead");
    expect(proxy.seen.tunnel).toBeUndefined();
  });

  test("a refresh of an ssh repo is refused with the same reason", async () => {
    const proxy = await _connectProxy();
    await _useProxy(proxy.url);
    const repo = _originRepo();
    _git(repo, "remote", "set-url", "origin", SSH_UNRESOLVABLE);
    await expect(fetchRef(repo, "main")).rejects.toThrow("Add it with its https URL instead");
    expect(proxy.seen.tunnel).toBeUndefined();
  });

  test("an ssh repo is not refused with the store switch off", async () => {
    const proxy = await _connectProxy();
    await updateInstanceSettings({ proxyEnabled: "true", proxyUrls: proxy.url });
    const err = String(await cloneRepo(SSH_UNRESOLVABLE, join(dir, "store", "clone")).catch((e: Error) => e));
    expect(err).not.toContain("https URL instead");
  });

  test.each(["", "http://alice:pa/ss-s3cret@127.0.0.1:9/path"])("the list %j has no valid proxy, so the clone is refused", async (urls) => {
    await _useProxy(urls);
    const err = String(await cloneRepo(UNRESOLVABLE, join(dir, "store", "clone")).catch((e: Error) => e));
    expect(err).toContain("no valid proxy");
    expect(err).not.toContain("s3cret");
  });

  test("a disabled proxy is left alone", async () => {
    const proxy = await _connectProxy();
    await _useProxy(proxy.url, "false");
    await expect(cloneRepo(UNRESOLVABLE, join(dir, "store", "clone"))).rejects.toThrow();
    expect(proxy.seen.tunnel).toBeUndefined();
  });
});
