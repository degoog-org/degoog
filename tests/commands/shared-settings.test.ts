import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  getCommandInstanceById,
  initPlugins,
} from "../../src/server/extensions/commands/registry";
import { initInterceptors } from "../../src/server/extensions/interceptors/registry";
import { getExtensionMetaGroups } from "../../src/server/extensions/resolve";
import { initSlotPlugins } from "../../src/server/extensions/slots/registry";
import {
  clearPluginSettingsCache,
  getSettings,
} from "../../src/server/utils/settings/plugin-settings";

const ENV = ["DEGOOG_DATA_DIR", "DEGOOG_PLUGINS_DIR", "DEGOOG_PLUGIN_SETTINGS_FILE"] as const;
const saved = Object.fromEntries(ENV.map((key) => [key, process.env[key]]));

const MANIFEST = `export const plugin = {
  id: "shared",
  name: "Shared",
  settingsSchema: [{ key: "url", label: "URL", type: "url", default: "https://example.com" }],
};`;
const COMMAND = `export const command = {
  name: "Command", description: "", trigger: "shared-probe",
  naturalLanguagePhrases: ["shared probe"],
  settingsSchema: [
    { key: "url", label: "URL again", type: "url" },
    { key: "token", label: "Token", type: "password", secret: true },
  ],
  configure(settings) { this.seen = settings; },
  async execute() { return { title: "", html: "" }; },
};`;
const SLOT = `export const slot = {
  name: "Card", description: "", position: "above-results",
  settingsSchema: [{ key: "size", label: "Size", type: "text" }],
  trigger: () => true,
  async execute() { return { html: "" }; },
};`;
const INTERCEPTOR = `export const interceptor = {
  name: "Recorder", description: "", async intercept(query) { return { query }; },
};`;

let dir = "";

const boot = async (parts: string[], settings: Record<string, Record<string, string>>): Promise<void> => {
  mkdirSync(join(dir, "plugins", "probe"), { recursive: true });
  writeFileSync(join(dir, "plugins", "probe", "index.js"), parts.join("\n"));
  writeFileSync(join(dir, "plugin-settings.json"), JSON.stringify(settings));
  clearPluginSettingsCache();
  await initSlotPlugins();
  await initInterceptors();
  await initPlugins();
};

const rows = async (): Promise<string[]> => {
  const { plugins, slots, interceptors } = await getExtensionMetaGroups();
  return [...plugins, ...slots, ...interceptors]
    .filter((row) => row.source !== "builtin")
    .map((row) => row.id);
};

const stored = (): Record<string, unknown> =>
  JSON.parse(readFileSync(join(dir, "plugin-settings.json"), "utf-8"));

const seen = (id: string): unknown =>
  (getCommandInstanceById(id) as unknown as { seen: unknown }).seen;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "degoog-shared-settings-"));
  process.env.DEGOOG_DATA_DIR = dir;
  process.env.DEGOOG_PLUGINS_DIR = join(dir, "plugins");
  process.env.DEGOOG_PLUGIN_SETTINGS_FILE = join(dir, "plugin-settings.json");
});

afterEach(() => {
  for (const key of ENV) {
    if (saved[key] === undefined) delete process.env[key];
    else process.env[key] = saved[key];
  }
  clearPluginSettingsCache();
  rmSync(dir, { recursive: true, force: true });
});

describe("a command whose plugin has a manifest", () => {
  test("shares one row and its saved settings with the slot", async () => {
    await boot([MANIFEST, SLOT, COMMAND], {
      shared: { size: "big" },
      "probe-command": { token: "abc", size: "small", disabled: "true", naturalLanguage: "true" },
    });

    expect(await rows()).toEqual(["shared"]);
    expect(stored()).toEqual({ shared: { token: "abc", size: "big", naturalLanguage: "true" } });
    expect(seen("shared")).toMatchObject({ url: "https://example.com", token: "abc", size: "big" });

    const [row] = (await getExtensionMetaGroups()).slots.filter((slot) => slot.id === "shared");
    const keys = row.settingsSchema.map((field) => field.key);
    expect(keys.slice(0, 4)).toEqual(["url", "size", "token", "naturalLanguage"]);
    expect(new Set(keys).size).toBe(keys.length);
    expect(row.settings.token).toBe("__SET__");

    await initPlugins();
    expect(await getSettings("shared")).toEqual({ token: "abc", size: "big", naturalLanguage: "true" });
  });

  test("stays off when its row was the plugin's only one", async () => {
    await boot([MANIFEST, INTERCEPTOR, COMMAND], {
      "probe-command": { token: "abc", disabled: "true" },
    });

    expect(await rows()).toEqual(["shared"]);
    expect(stored()).toEqual({ shared: { token: "abc", disabled: "true" } });
  });

  test("changes nothing for plugins without one", async () => {
    await boot([SLOT, COMMAND], { "probe-command": { token: "abc" } });

    expect(await rows()).toEqual(["probe-command", "probe-slot"]);
    expect(stored()).toEqual({ "probe-command": { token: "abc" } });
    expect(seen("probe-command")).toEqual({ token: "abc" });
  });
});
