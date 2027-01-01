import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { initPlugins } from "../../src/server/extensions/commands/registry";
import { initPluginRoutes } from "../../src/server/extensions/plugin-routes/registry";
import { initSlotPlugins } from "../../src/server/extensions/slots/registry";
import pluginRoutes from "../../src/server/routes/extensions/plugin-routes";
import { makeExtID } from "../../src/server/utils/extension-support/extension-id";
import {
  clearPluginSettingsCache,
  setSettings,
} from "../../src/server/utils/settings/plugin-settings";
import {
  oldCommand,
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const ROUTES = `export const routes = [{ method: "get", path: "/go", handler: () => new Response("went") }];\n`;
const SLOT = `export const slot = { id: "both-slot", name: "Both", description: "", position: "above-results", trigger: () => true, execute: async () => ({ html: "" }) };\n`;

let folders: PluginFolders;

const ask = async (folder: string): Promise<number> =>
  (await pluginRoutes.request(`/api/plugin/${folder}/go`)).status;

const turnOff = (folder: string): Promise<void> =>
  setSettings(makeExtID(folder, "command"), { disabled: "true" });

beforeAll(async () => {
  folders = await openPluginFolders();
  clearPluginSettingsCache();
  await folders.write({
    "alone/index.js": oldCommand("alone", "") + ROUTES,
    "both/index.js": oldCommand("both", "") + SLOT + ROUTES,
  });
  await initPlugins();
  await initSlotPlugins();
  await initPluginRoutes();
});

afterAll(async () => {
  await folders.close();
  clearPluginSettingsCache();
});

describe("the addresses of an old plugin with a command", () => {
  test("stop answering once the plugin is switched off", async () => {
    expect(await ask("alone")).toBe(200);
    await turnOff("alone");
    expect(await ask("alone")).toBe(403);
  });

  test("keep answering while another part of it is still on", async () => {
    expect(await ask("both")).toBe(200);
    await turnOff("both");
    expect(await ask("both")).toBe(200);
  });
});
