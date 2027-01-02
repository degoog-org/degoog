import { afterAll, beforeAll, expect, test } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  getInterceptorMeta,
  reloadInterceptors,
} from "../../src/server/extensions/interceptors/registry";
import {
  getSearchBarActionExtensionMeta,
  reloadSearchBarActions,
} from "../../src/server/extensions/search-bar/registry";
import {
  getSearchResultTabExtensionMeta,
  reloadSearchResultTabs,
} from "../../src/server/extensions/search-result-tabs/registry";
import {
  getSlotExtensionMeta,
  reloadSlotPlugins,
} from "../../src/server/extensions/slots/registry";

const SCHEMA = `[{ key: "a", label: "A", type: "text" }]`;
const INTERCEPTOR = `export const interceptor = { name: "I", description: "", settingsSchema: ${SCHEMA}, intercept: async (query) => ({ query }) };`;
const SLOT = `export const slot = { name: "S", description: "", position: "above-results", trigger: () => false, execute: async () => ({ html: "" }) };`;

const PLUGINS: Record<string, string> = {
  cleaner: INTERCEPTOR,
  speller: `export const plugin = { id: "own-id", name: "Speller" };\n${INTERCEPTOR}\n${SLOT}`,
  books: `export const tab = { name: "T", settingsSchema: ${SCHEMA}, executeSearch: async () => ({ results: [] }) };`,
  mic: `export const searchBarActions = [{ id: "m", label: "M", type: "custom", settingsSchema: ${SCHEMA} }];`,
};

const dir = mkdtempSync(join(tmpdir(), "degoog-plugin-types-"));
const savedDir = process.env.DEGOOG_PLUGINS_DIR;

const reloadAll = async (): Promise<void> => {
  await reloadInterceptors();
  await reloadSlotPlugins();
  await reloadSearchBarActions();
  await reloadSearchResultTabs();
};

beforeAll(async () => {
  for (const [folder, code] of Object.entries(PLUGINS)) {
    mkdirSync(join(dir, folder));
    writeFileSync(join(dir, folder, "index.js"), code);
  }
  process.env.DEGOOG_PLUGINS_DIR = dir;
  await reloadAll();
});

afterAll(async () => {
  process.env.DEGOOG_PLUGINS_DIR = join(dir, "gone");
  rmSync(dir, { recursive: true, force: true });
  await reloadAll();
  if (savedDir === undefined) delete process.env.DEGOOG_PLUGINS_DIR;
  else process.env.DEGOOG_PLUGINS_DIR = savedDir;
});

test("a plugin's type comes from what its index file exports, not from its id", async () => {
  const metas = [
    ...(await getInterceptorMeta()),
    ...(await getSlotExtensionMeta()),
    ...(await getSearchBarActionExtensionMeta()),
    ...(await getSearchResultTabExtensionMeta()),
  ].filter((meta) => meta.source !== "builtin");

  expect(Object.fromEntries(metas.map((meta) => [meta.id, meta.pluginType]))).toEqual({
    "interceptor-cleaner": "interceptor",
    "own-id": "slot",
    "mic-command": "searchBarAction",
    "books-tab": "search-result-tab",
  });
});
