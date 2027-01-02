import { afterEach, beforeEach, describe, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  getCommandInstanceById,
  initPlugins,
} from "../../src/server/extensions/commands/registry";
import { safeToLog } from "../../src/server/extensions/known-secrets";
import { initInterceptors } from "../../src/server/extensions/interceptors/registry";
import { findOptionsProvider, getExtensionMetaGroups } from "../../src/server/extensions/resolve";
import { getSlotPluginById, initSlotPlugins } from "../../src/server/extensions/slots/registry";
import {
  clearPluginSettingsCache,
  getSettings,
} from "../../src/server/utils/settings/plugin-settings";
import {
  readExtensionsBackup,
  restoreExtensions,
} from "../../src/server/utils/settings/settings-backup-extensions";

const ENV = ["DEGOOG_DATA_DIR", "DEGOOG_PLUGINS_DIR", "DEGOOG_PLUGIN_SETTINGS_FILE"] as const;
const saved = Object.fromEntries(ENV.map((key) => [key, process.env[key]]));

const MANIFEST = `export const plugin = {
  id: "Shared",
  name: "Shared",
  settingsSchema: [
    { key: "url", label: "URL", type: "url", default: "https://example.com" },
    { key: "token", label: "Token", type: "text" },
  ],
  getFieldOptions: () => ({ options: [{ value: "plugin" }] }),
};`;
const COMMAND = `export const command = {
  name: "Command", description: "", trigger: "shared-probe",
  naturalLanguagePhrases: ["shared probe"],
  settingsSchema: [
    { key: "url", label: "URL again", type: "url", default: "https://example.org" },
    { key: "token", label: "Token", type: "password", secret: true },
  ],
  configure(settings) { this.seen = settings; },
  getFieldOptions: () => ({ options: [{ value: "command" }] }),
  async execute() { return { title: "", html: "" }; },
};`;
const SLOT = `export const slot = {
  name: "Card", description: "", position: "above-results",
  settingsSchema: [{ key: "size", label: "Size", type: "text" }],
  trigger: () => true,
  configure(settings) { this.seen = settings; },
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

const seen = (hook: unknown): unknown => (hook as { seen: unknown }).seen;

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

    expect(await rows()).toEqual(["Shared"]);
    expect(stored()).toEqual({ shared: { token: "abc", size: "big", naturalLanguage: "true" } });
    const values = { url: "https://example.com", token: "abc", size: "big" };
    expect(seen(getCommandInstanceById("Shared"))).toMatchObject(values);
    expect(seen(getSlotPluginById("Shared"))).toMatchObject(values);

    const [row] = (await getExtensionMetaGroups()).slots.filter((slot) => slot.id === "Shared");
    const keys = row.settingsSchema.map((field) => field.key);
    expect(keys.slice(0, 4)).toEqual(["url", "token", "size", "naturalLanguage"]);
    expect(new Set(keys).size).toBe(keys.length);
    expect(row.settings.token).toBe("__SET__");
    expect(await findOptionsProvider("Shared", "token")?.("token", {})).toEqual({ options: [{ value: "command" }] });
    expect(await findOptionsProvider("Shared", "size")?.("size", {})).toEqual({ options: [{ value: "plugin" }] });

    clearPluginSettingsCache();
    await initPlugins();
    expect(await getSettings("Shared")).toEqual({ token: "abc", size: "big", naturalLanguage: "true" });
  });

  test("stays off when its row was the plugin's only one", async () => {
    await boot([MANIFEST, INTERCEPTOR, COMMAND], {
      shared: { disabled: "" },
      "probe-command": { token: "abc", disabled: "true" },
    });

    expect(await rows()).toEqual(["Shared"]);
    expect(stored()).toEqual({ shared: { token: "abc", disabled: "true" } });
    expect(seen(getCommandInstanceById("Shared"))).toBeUndefined();
  });

  test("starts even when another hook rejects the moved settings", async () => {
    const picky = SLOT.replace("this.seen = settings;", 'if (settings.token) throw new Error("no");');
    await boot([MANIFEST, picky, COMMAND], { "probe-command": { token: "abc" } });

    expect(seen(getCommandInstanceById("Shared"))).toMatchObject({ token: "abc" });
  });

  test("keeps its settings when the manifest already uses the command's id", async () => {
    const settings = { "probe-command": { token: "abc", disabled: "true" } };
    await boot([MANIFEST.replace("Shared", "probe-command"), COMMAND], settings);

    expect(await rows()).toEqual(["probe-command"]);
    expect(stored()).toEqual(settings);
  });

  test("a field left blank on the shared row doesn't wipe the one saved for the command", async () => {
    await boot([MANIFEST, SLOT, COMMAND], {
      shared: { url: "", token: "", size: "big" },
      "probe-command": { url: "https://saved.example", token: "abc" },
    });

    expect(stored()).toEqual({ shared: { url: "https://saved.example", token: "abc", size: "big" } });
  });

  test("keeps its own settings when the manifest id is a reserved one", async () => {
    const settings = { "probe-command": { token: "abc" } };
    await boot([MANIFEST.replace("Shared", "__proto__"), COMMAND], settings);

    expect(stored()).toEqual(settings);
    expect(seen(getCommandInstanceById("probe-command"))).toMatchObject({ token: "abc" });
  });

  test("a backup made before the move still restores the command's settings", async () => {
    await boot([MANIFEST, SLOT, COMMAND], { shared: { token: "now", size: "now" } });
    await restoreExtensions(
      readExtensionsBackup({
        settings: { shared: { size: "big" }, "probe-command": { token: "abc", disabled: "true" } },
      }),
    );

    expect(stored()).toEqual({ shared: { token: "abc", size: "big" } });
  });

  test("a backup with only the command's row leaves the slot's other settings running", async () => {
    await boot([MANIFEST, SLOT, COMMAND], { shared: { token: "now", size: "big" } });
    await restoreExtensions(readExtensionsBackup({ settings: { "probe-command": { token: "abc" } } }));

    expect(stored()).toEqual({ shared: { token: "abc", size: "big" } });
    expect(seen(getSlotPluginById("Shared"))).toMatchObject({ token: "abc", size: "big" });
  });

  test("a backup that spells the shared id with capitals still wins over the command's row", async () => {
    await boot([MANIFEST, SLOT, COMMAND], {});
    await restoreExtensions(
      readExtensionsBackup({ settings: { Shared: { token: "new" }, "probe-command": { token: "old" } } }),
    );

    expect(stored()).toEqual({ shared: { token: "new" } });
  });

  test("a reserved id on the command itself doesn't lose its settings either", async () => {
    const settings = { "probe-command": { token: "abc" } };
    const own = COMMAND.replace("{", '{ pluginManifest: { id: "__proto__", name: "Shared" },');
    await boot([own], settings);

    expect(stored()).toEqual(settings);
  });

  test("a field only the manifest declares gets the manifest's options", async () => {
    const manifest = MANIFEST.replace("settingsSchema: [", 'settingsSchema: [{ key: "region", label: "Region", type: "text" },');
    await boot([manifest, COMMAND], {});

    expect(await findOptionsProvider("Shared", "region")?.("region", {})).toEqual({ options: [{ value: "plugin" }] });
  });

  test("a secret only the manifest declares stays out of the logs", async () => {
    const manifest = MANIFEST.replace("settingsSchema: [", 'settingsSchema: [{ key: "pass", secret: true },');
    await boot([manifest, COMMAND], { shared: { pass: "a-saved-pass-1234" } });

    expect(String(await safeToLog(new TypeError("failed for a-saved-pass-1234")))).not.toContain("a-saved-pass");
  });

  test("isn't called safe for the visitor's address unless both hooks say so", async () => {
    await boot([MANIFEST, SLOT.replace("{", "{ isClientExposed: false,"), COMMAND], {});
    const [row] = (await getExtensionMetaGroups()).slots.filter((slot) => slot.id === "Shared");

    expect(row.isClientExposed).toBeUndefined();
  });

  test("changes nothing for plugins without one", async () => {
    await boot([SLOT, COMMAND], { "probe-command": { token: "abc" } });

    expect(await rows()).toEqual(["probe-command", "probe-slot"]);
    expect(stored()).toEqual({ "probe-command": { token: "abc" } });
    expect(seen(getCommandInstanceById("probe-command"))).toEqual({ url: "https://example.org", token: "abc" });
  });
});
