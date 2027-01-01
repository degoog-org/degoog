import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import { initSlotPlugins } from "../../src/server/extensions/slots/registry";
import { runSlotPlugins } from "../../src/server/extensions/slots/run";
import { logger } from "../../src/server/utils/logger";
import { prunePluginAssets } from "../../src/server/utils/extension-support/plugin-assets";
import { clearPluginSettingsCache } from "../../src/server/utils/settings/plugin-settings";
import {
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const slot = (name: string, trigger: string, execute: string): string => `
import { extension } from "degoog";
export default extension({ name: "${name}", slot: {
  position: "above-results",
  trigger: ${trigger},
  execute: ${execute},
} });`;

let folders: PluginFolders;
const warn = spyOn(logger, "warn").mockImplementation(() => {});

beforeAll(async () => {
  folders = await openPluginFolders();
  clearPluginSettingsCache();
  await folders.write({
    "coin/index.jsx": slot(
      "coin",
      "() => true",
      "async (query, { coin }) => <p>{coin[query]}</p>",
    ),
    "tails/index.jsx": slot(
      "tails",
      "(query) => query.toLowercase()",
      "() => <p>tails</p>",
    ),
  });
  await initSlotPlugins();
});

afterAll(async () => {
  warn.mockRestore();
  await folders.close();
  prunePluginAssets(folders.dir);
});

test("a slot that fails says so once, with the line and without what was searched", async () => {
  for (const query of ["Zzyzxville", "Zzyzxville again"])
    await runSlotPlugins(query);
  const told = warn.mock.calls
    .map((args) => args.join(" "))
    .filter((line) => /coin|tails/.test(line))
    .sort();
  expect(told).toEqual([
    expect.stringMatching(
      /coin: the slot failed with a TypeError at index\.jsx:6,/,
    ),
    expect.stringMatching(
      /tails: the slot's trigger failed with a TypeError at index\.jsx:5,/,
    ),
  ]);
  expect(told.join()).not.toContain("Zzyzx");
});
