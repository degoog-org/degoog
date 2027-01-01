import { afterAll, beforeAll, beforeEach, expect, test } from "bun:test";
import { Hono } from "hono";
import { initPlugins } from "../../src/server/extensions/commands/registry";
import { onSide } from "../../src/server/extensions/deprecated/side";
import { initInterceptors } from "../../src/server/extensions/interceptors/registry";
import { initPluginRoutes } from "../../src/server/extensions/plugin-routes/registry";
import { initSearchResultTabs } from "../../src/server/extensions/search-result-tabs/registry";
import { initSlotPlugins } from "../../src/server/extensions/slots/registry";
import { initPartless } from "../../src/server/extensions/toolkit/partless";
import extensionRoutes from "../../src/server/routes/extensions/extensions";
import type { ExtensionMeta } from "../../src/server/types/extension";
import {
  clearPluginSettingsCache,
  getSettings,
  setSettings,
} from "../../src/server/utils/settings/plugin-settings";
import {
  clearServerSettingsCache,
  updateInstanceSettings,
} from "../../src/server/utils/settings/server-settings";
import {
  oldCommand,
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const ENV = [
  "DEGOOG_SERVER_SETTINGS_FILE",
  "DEGOOG_DANGEROUSLY_NO_PASSWORD",
  "DEGOOG_SETTINGS_PASSWORDS",
  "DEGOOG_OUTGOING_ALLOWED_HOSTS",
] as const;
const before = ENV.map((name) => process.env[name]);

const PARTS: Record<string, string> = {
  command: `command: { trigger: "command", execute: () => "a" }`,
  slot: `slot: { position: "above-results", trigger: () => true, execute: () => "a" }`,
  tab: `settingsSchema: [{ key: "address", label: "Address", type: "url" }], tab: { executeSearch: async () => ({ results: [] }) }`,
  interceptor: `interceptor: { intercept: (query) => ({ query }) }`,
  both: `command: { trigger: "both", execute: () => "a" }, slot: { position: "home", execute: () => "a" }`,
  named: `id: "my-own-id", command: { trigger: "named", execute: () => "a" }`,
  routes: `routes: [{ method: "get", path: "/a", handler: () => "a" }]`,
  taken: `settingsSchema: [{ key: "ignoreProxy", label: "Mine", type: "toggle" }], command: { trigger: "taken", execute: () => "a" }`,
};
const KINDS = Object.keys(PARTS).filter((kind) => kind !== "taken");

const kept = new Map<string, typeof fetch>();
Object.assign(globalThis, {
  keepPluginFetch: (name: string, ask: typeof fetch) => kept.set(name, ask),
});

const home = Bun.serve({
  port: 0,
  hostname: "127.0.0.1",
  fetch: () => new Response("home"),
});
const proxy = Bun.listen({
  port: 0,
  hostname: "127.0.0.1",
  socket: {
    data: (socket, asked) => {
      socket.write(
        asked.toString().startsWith("CONNECT")
          ? "HTTP/1.1 200 OK\r\n\r\n"
          : "HTTP/1.1 200 OK\r\nContent-Length: 5\r\n\r\nproxy",
      );
    },
  },
});
const app = new Hono().route("/", extensionRoutes);

let folders: PluginFolders;

const ask = async (name: string): Promise<string> =>
  (await kept.get(name)!(home.url.href)).text();

const cards = async (): Promise<ExtensionMeta[]> => {
  const res = await onSide("new", () => app.request("/api/extensions"));
  return ((await res.json()) as { plugins: ExtensionMeta[] }).plugins;
};

const card = async (kind: string): Promise<ExtensionMeta> =>
  (await cards()).find(({ displayName }) => displayName === kind)!;

const hasSwitch = ({ settingsSchema }: ExtensionMeta): boolean =>
  settingsSchema.some(({ key }) => key === "ignoreProxy");

const save = async (kind: string, ignoreProxy: string): Promise<void> => {
  const { id } = await card(kind);
  const res = await app.request(`/api/extensions/${id}/settings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ignoreProxy }),
  });
  expect(res.status).toBe(200);
};

const useProxy = (proxyEnabled: string): Promise<unknown> =>
  updateInstanceSettings({
    proxyEnabled,
    proxyUrls: `http://127.0.0.1:${proxy.port}`,
  });

beforeAll(async () => {
  folders = await openPluginFolders();
  process.env.DEGOOG_SERVER_SETTINGS_FILE = `${folders.dir}/../server.json`;
  process.env.DEGOOG_OUTGOING_ALLOWED_HOSTS = "127.0.0.1";
  delete process.env.DEGOOG_SETTINGS_PASSWORDS;
  clearPluginSettingsCache();
  clearServerSettingsCache();
  await folders.write({
    ...Object.fromEntries(
      Object.entries(PARTS).map(([kind, part]) => [
        `${kind}/index.jsx`,
        `import { extension } from "degoog";\nexport default extension({ name: "${kind}", init(ctx) { keepPluginFetch("${kind}", ctx.fetch); }, ${part} });`,
      ]),
    ),
    "old/index.js": oldCommand("old", "a"),
  });
  await Promise.all([
    initSlotPlugins(),
    initInterceptors(),
    initSearchResultTabs(),
    initPartless(),
  ]);
  await initPlugins();
  await initPluginRoutes();
});

beforeEach(async () => {
  process.env.DEGOOG_DANGEROUSLY_NO_PASSWORD = "true";
  await useProxy("true");
});

afterAll(async () => {
  ENV.forEach((name, i) => {
    if (before[i] === undefined) delete process.env[name];
    else process.env[name] = before[i];
  });
  proxy.stop(true);
  await Promise.all([home.stop(true), folders.close()]);
  clearPluginSettingsCache();
  clearServerSettingsCache();
});

test.each(KINDS)(
  "%s follows the proxy until the owner says no",
  async (kind) => {
    const { configurable, settingsSchema } = await card(kind);
    expect(configurable).toBe(true);
    expect(settingsSchema.at(-1)).toMatchObject({
      key: "ignoreProxy",
      label: "Ignore proxy",
      advanced: true,
    });
    expect(await ask(kind)).toBe("proxy");

    await save(kind, "true");
    expect(await ask(kind)).toBe("home");

    await save(kind, "false");
    expect(await ask(kind)).toBe("proxy");
  },
);

test("one plugin's switch leaves the others alone", async () => {
  await save("command", "true");
  expect(await ask("slot")).toBe("proxy");
  await save("command", "false");
});

test("without a proxy there is no switch, and what was saved stays", async () => {
  await save("command", "true");
  await useProxy("false");
  expect((await cards()).filter(hasSwitch).map((c) => c.displayName)).toEqual([
    "taken",
  ]);
  const { id } = await card("command");
  await app.request(`/api/extensions/${id}/settings`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ disabled: "false" }),
  });
  await useProxy("true");
  expect((await getSettings(id)).ignoreProxy).toBe("true");
  expect(await ask("command")).toBe("home");
  await save("command", "false");
});

test("an author's own setting with that key keeps its meaning", async () => {
  const own = (await card("taken")).settingsSchema;
  expect(own.map(({ label }) => label)).toEqual(["Mine"]);
  await save("taken", "true");
  expect(await ask("taken")).toBe("proxy");
});

test("old plugins don't get it", async () => {
  const old = (await cards()).find(({ id }) => id === "old-command")!;
  expect(hasSwitch(old)).toBe(false);
});

test("the allowed hosts still count", async () => {
  await save("command", "true");
  expect(kept.get("command")!("https://elsewhere.invalid/")).rejects.toThrow(
    "OutgoingError",
  );
  await save("command", "false");
});

test("whoever isn't signed in doesn't see it and can't change it", async () => {
  await setSettings("command-command", { ignoreProxy: "true" });
  delete process.env.DEGOOG_DANGEROUSLY_NO_PASSWORD;
  process.env.DEGOOG_SETTINGS_PASSWORDS = "secret";
  const seen = await cards();
  expect(seen.filter(hasSwitch).map((c) => c.displayName)).toEqual(["taken"]);
  expect(seen.every(({ settings }) => !("ignoreProxy" in settings))).toBe(true);
  const res = await app.request("/api/extensions/command-command/settings", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ ignoreProxy: "false" }),
  });
  expect(res.status).toBe(401);
  delete process.env.DEGOOG_SETTINGS_PASSWORDS;
});
