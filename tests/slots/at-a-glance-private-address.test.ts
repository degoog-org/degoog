import { afterAll, beforeAll, describe, expect, mock, test } from "bun:test";
import * as dns from "dns/promises";
import { mkdtemp, rm } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import type { ScoredResult } from "../../src/shared/search-types";
import type { SlotPluginContext } from "../../src/server/types/extension";

mock.module("dns/promises", () => ({
  ...dns,
  lookup: async (host: string) => [
    { address: host === "public.example" ? "93.184.215.14" : "192.168.1.9", family: 4 },
  ],
}));

const { clearServerSettingsCache, updateInstanceSettings } = await import(
  "../../src/server/utils/settings/server-settings"
);
const { goesThroughProxy } = await import("../../src/server/utils/net/outgoing");
const { slot } = await import("../../src/server/extensions/commands/builtins/at-a-glance");

const PAGE_TEXT =
  "The router password for this private network is written on this page for everybody to read.";
const SNIPPET = "A router page with a snippet that is long enough to be shown on its own here.";
const origSettings = process.env.DEGOOG_SERVER_SETTINGS_FILE;
let dir: string;

const _search = async (url: string, redirect?: string) => {
  const calls: string[] = [];
  const context = {
    results: [{ title: "Router", url, snippet: SNIPPET, score: 1, sources: ["Test"] }] as unknown as ScoredResult[],
    fetch: async (target: string) => {
      calls.push(target);
      if (redirect && target === url) {
        return new Response(null, { status: 302, headers: { location: redirect } });
      }
      return new Response(`<main><p>${PAGE_TEXT}</p></main>`, { headers: { "content-type": "text/html" } });
    },
  } as unknown as SlotPluginContext;
  slot.t = ((key: string) => key) as unknown as typeof slot.t;
  const { html } = await slot.execute("router", context);
  return { html, calls };
};

beforeAll(async () => {
  dir = await mkdtemp(join(tmpdir(), "degoog-glance-private-"));
  process.env.DEGOOG_SERVER_SETTINGS_FILE = join(dir, "server-settings.json");
  clearServerSettingsCache();
  await updateInstanceSettings({ proxyEnabled: "true", proxyUrls: "http://127.0.0.1:9" });
});

afterAll(async () => {
  if (origSettings === undefined) delete process.env.DEGOOG_SERVER_SETTINGS_FILE;
  else process.env.DEGOOG_SERVER_SETTINGS_FILE = origSettings;
  clearServerSettingsCache();
  await rm(dir, { recursive: true, force: true });
});

describe("at a glance with a proxy on", () => {
  test("still reads a public page", async () => {
    expect(await goesThroughProxy()).toBe(true);
    const { html } = await _search("http://public.example/a");
    expect(html).toContain("router password");
  });

  test("never reads a public name that points at a private address", async () => {
    const { html, calls } = await _search("http://sneaky.example/b");
    expect(calls).toEqual([]);
    expect(html).toContain("A router page");
    expect(html).not.toContain("router password");
  });

  test("never follows a redirect to one either", async () => {
    const { html, calls } = await _search("http://public.example/c", "http://sneaky.example/c");
    expect(calls).toEqual(["http://public.example/c"]);
    expect(html).not.toContain("router password");
  });
});
