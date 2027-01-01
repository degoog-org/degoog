import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { buildContext } from "../../src/server/extensions/toolkit/context";
import type { ToolkitContext } from "../../src/server/extensions/toolkit/types";
import { initTransports } from "../../src/server/extensions/transports/registry";
import { bootCircuit } from "../../src/server/utils/extension-support/translation-circuit";
import {
  clearServerSettingsCache,
  updateInstanceSettings,
} from "../../src/server/utils/settings/server-settings";

const ENV = ["DEGOOG_SERVER_SETTINGS_FILE", "DEGOOG_TRANSPORTS_DIR", "DEGOOG_OUTGOING_ALLOWED_HOSTS"] as const;
const DEAD_PROXY = "http://127.0.0.1:9";
const before = ENV.map((name) => process.env[name]);

const site = Bun.serve({ port: 0, hostname: "127.0.0.1", fetch: () => new Response("home") });

let dir: string;
let ctx: ToolkitContext;

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "degoog-toolkit-fetch-"));
  process.env.DEGOOG_SERVER_SETTINGS_FILE = join(dir, "server-settings.json");
  process.env.DEGOOG_TRANSPORTS_DIR = join(dir, "transports");
  process.env.DEGOOG_OUTGOING_ALLOWED_HOSTS = "127.0.0.1";
  clearServerSettingsCache();
  await updateInstanceSettings({ proxyEnabled: "true", proxyUrls: DEAD_PROXY });
  ctx = await buildContext(
    { folder: "mine", dir, t: bootCircuit({}), schema: [], settingsId: "mine-command" },
    {},
  );
});

afterAll(async () => {
  ENV.forEach((name, i) => {
    if (before[i] === undefined) delete process.env[name];
    else process.env[name] = before[i];
  });
  clearServerSettingsCache();
  await initTransports(true);
  await site.stop(true);
  await rm(dir, { recursive: true, force: true });
});

describe("ctx.fetch", () => {
  test("goes through the admin's proxy", async () => {
    expect(ctx.fetch(site.url.href)).rejects.toThrow();
  });

  test("skips the proxy when the author says so, for the admin's own server", async () => {
    expect(await (await ctx.fetch(site.url.href, { proxy: false })).text()).toBe("home");
  });

  test("keeps to the allowed hosts either way", async () => {
    for (const proxy of [true, false]) {
      expect(ctx.fetch("https://elsewhere.invalid/", { proxy })).rejects.toThrow("OutgoingError");
    }
  });
});

describe("ctx.fetch through a transport", () => {
  test("says why the transport failed, without the address", async () => {
    await mkdir(join(dir, "transports/picky"), { recursive: true });
    await writeFile(
      join(dir, "transports/picky/index.js"),
      `export default { name: "picky", available: () => true, fetch: async (url) => {
        if (url.endsWith("/closed")) throw new Error("no browser for " + url);
        return new Response("from picky");
      } };`,
    );
    await initTransports(true);
    expect(await (await ctx.fetch(site.url.href, { transport: "picky-transport" })).text()).toBe("from picky");
    expect(ctx.fetch(`${site.url.href}closed`, { transport: "picky-transport" })).rejects.toThrow("no browser for <address>");
    expect(ctx.fetch(site.url.href, { transport: "gone" })).rejects.toThrow("there is no transport called gone");
  });
});

describe("ctx.useCache", () => {
  test("reads what another extension left there when the author says it's shared", async () => {
    const { useCache } = await import("../../src/server/utils/cache/cache");
    await useCache<string>("transport:mock:status", 1000).set("current", "warm");
    expect(await ctx.useCache<string>("transport:mock:status", 1000, { shared: true }).get("current")).toBe("warm");
    expect(await ctx.useCache<string>("transport:mock:status", 1000).get("current")).toBeNull();
  });

  test("never reads what the old version of the plugin wrote", async () => {
    const { useCache } = await import("../../src/server/utils/cache/cache");
    await useCache<string>("books", 1000).set("a", "old");
    const own = ctx.useCache<string>("books", 1000);
    expect(await own.get("a")).toBeNull();
    await own.set("a", "new");
    expect(await useCache<string>("books", 1000).get("a")).toBe("old");
  });
});
