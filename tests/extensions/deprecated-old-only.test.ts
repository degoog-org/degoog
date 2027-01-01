import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import {
  initPlugins,
  reloadCommands,
} from "../../src/server/extensions/commands/registry";
import { onSide, type Side } from "../../src/server/extensions/deprecated/side";
import { initInterceptors } from "../../src/server/extensions/interceptors/registry";
import { getExtensionMetaGroups } from "../../src/server/extensions/resolve";
import { initSearchBarActions } from "../../src/server/extensions/search-bar/registry";
import { initSearchResultTabs } from "../../src/server/extensions/search-result-tabs/registry";
import { initSlotPlugins } from "../../src/server/extensions/slots/registry";
import { initPartless } from "../../src/server/extensions/toolkit/partless";
import {
  clearPluginSettingsCache,
  setSettings,
} from "../../src/server/utils/settings/plugin-settings";
import {
  oldCommand,
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const SCHEMA = `settingsSchema: [{ key: "city", label: "City", type: "text" }]`;

const newCommand = (trigger: string): string => `
import { extension } from "degoog";
export default extension({ name: "${trigger}", command: { trigger: "${trigger}", execute: () => <b>new</b> } });
`;

const BROKEN = `import { extension } from "degoog";\nthrow new Error("boom");\nexport default extension({ name: "x" });`;

let folders: PluginFolders;

const marks = (side: Side): Promise<Record<string, boolean>> =>
  onSide(side, async () => {
    const metas = Object.values(await getExtensionMetaGroups()).flat();
    return Object.fromEntries(
      metas.map((meta) => [meta.id, meta.usesOldSystem === true]),
    );
  });

beforeAll(async () => {
  folders = await openPluginFolders();
  clearPluginSettingsCache();
  await folders.write({
    "old/index.js": oldCommand("old", "old"),
    "moved/deprecated/index.js": oldCommand("moved", "old"),
    "off/index.js": oldCommand("off", "old"),
    "react-source/index.js": oldCommand("react", "built"),
    "react-source/index.jsx": `import React from "react";\n`,
    "both/index.js": oldCommand("both", "old"),
    "both/index.jsx": newCommand("both"),
    "broken/index.js": oldCommand("broken", "old"),
    "broken/index.jsx": BROKEN,
    "new/index.jsx": newCommand("new"),
    "panel/index.js": `export const slot = { id: "panel", name: "panel", description: "", position: "above-results", trigger: () => true, execute: async () => ({ html: "" }) };`,
    "filter/index.js": `export const interceptor = { name: "filter", description: "", intercept: async (query) => ({ query }) };`,
    "tab/index.js": `export const searchResultTab = { id: "tab", name: "tab", ${SCHEMA}, executeSearch: async () => ({ results: [] }) };`,
    "button/index.js": `export const searchBarActions = [{ id: "go", label: "Go", type: "custom", ${SCHEMA} }];`,
  });
  await setSettings("off-command", { disabled: "true" });
  await initPlugins();
  await initSlotPlugins();
  await initInterceptors();
  await initSearchResultTabs();
  await initSearchBarActions();
  await initPartless();
});

afterAll(() => folders.close());

describe("the old system mark", () => {
  for (const side of ["old", "new"] as const) {
    test(`is only on plugins without a new version, with a theme on the ${side} side`, async () => {
      const marked = Object.entries(await marks(side)).flatMap(([id, isOld]) =>
        isOld ? [id] : [],
      );
      expect(marked.sort()).toEqual([
        "button-command",
        "interceptor-filter",
        "moved-command",
        "off-command",
        "old-command",
        "panel-slot",
        "react-source-command",
        "tab-tab",
      ]);
    });
  }

  test("plugins with both versions, a new one that fails to load, only a new one, and built-in ones don't have it", async () => {
    expect(await marks("new")).toMatchObject({
      "both-command": false,
      "broken-command": false,
      "new-command": false,
      "help-command": false,
    });
  });

  test("goes away once the plugin gets its new version", async () => {
    await folders.write({ "old/index.jsx": newCommand("old") });
    await reloadCommands(true);
    expect((await marks("new"))["old-command"]).toBe(false);
    expect((await marks("old"))["old-command"]).toBe(false);
  });
});
