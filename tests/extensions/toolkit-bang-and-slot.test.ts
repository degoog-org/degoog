import { afterAll, beforeAll, expect, test } from "bun:test";
import { initPlugins } from "../../src/server/extensions/commands/registry";
import { onSide } from "../../src/server/extensions/deprecated/side";
import { getExtensionMetaGroups } from "../../src/server/extensions/resolve";
import { initSlotPlugins } from "../../src/server/extensions/slots/registry";
import {
  clearPluginSettingsCache,
  setSettings,
} from "../../src/server/utils/settings/plugin-settings";
import {
  oldCommand,
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const SLOT = `slot: { position: "home", execute: () => <b>slot</b> }`;
const COMMAND = `execute: () => <b>bang</b>`;

const toolkit = (name: string, parts: string): string => `
import { extension } from "degoog";
export default extension({ name: "${name}", ${parts} });
`;

const OLD_PAIR = `
export const plugin = { id: "old-pair", name: "old-pair", settingsSchema: [{ key: "city", label: "City", type: "text" }] };
export const command = { name: "old-pair", description: "", trigger: "old-pair", execute: async () => ({ title: "", html: "" }) };
export const slot = { name: "old-pair", description: "", position: "above-results", trigger: () => true, execute: async () => ({ html: "" }) };
`;

let folders: PluginFolders;

const groups = () => onSide("new", () => getExtensionMetaGroups());

beforeAll(async () => {
  folders = await openPluginFolders();
  clearPluginSettingsCache();
  await folders.write({
    "alone/index.js": oldCommand("alone", "old"),
    "old-pair/index.js": OLD_PAIR,
    "pair/index.jsx": toolkit(
      "pair",
      `command: { trigger: "pair", ${COMMAND} }, ${SLOT}`,
    ),
    "panel/index.jsx": toolkit("panel", SLOT),
    "zebra/index.jsx": toolkit(
      "zebra",
      `command: { trigger: "zebra", ${COMMAND} }`,
    ),
  });
  await setSettings("pair-command", { disabled: "true" });
  await initSlotPlugins();
  await initPlugins();
});

afterAll(() => folders.close());

test("a plugin with a bang and a slot is listed once, as a bang, so it has a switch", async () => {
  const { plugins, slots } = await groups();
  const found = [...plugins, ...slots].filter(
    ({ id }) => id === "pair-command",
  );
  expect(found).toHaveLength(1);
  expect(found[0]).toMatchObject({
    type: "command",
    pluginType: "command",
    trigger: "pair",
    source: "plugin",
    configurable: false,
    settings: { disabled: "true" },
  });
});

test("it stays in its place between the other bangs", async () => {
  const { plugins } = await groups();
  const ids = plugins
    .filter(({ source }) => source === "plugin")
    .map(({ id }) => id);
  expect(ids).toEqual(["alone-command", "pair-command", "zebra-command"]);
});

test("a plugin with only a slot and an old plugin with both stay slots", async () => {
  const { slots } = await groups();
  const kinds = Object.fromEntries(
    slots.map(({ id, pluginType, trigger }) => [id, [pluginType, trigger]]),
  );
  expect(Object.values(kinds)).toContainEqual(["slot", undefined]);
  expect(
    Object.keys(kinds).filter((id) => /panel|old-pair/.test(id)),
  ).toHaveLength(2);
  expect(Object.values(kinds).every(([kind]) => kind === "slot")).toBe(true);
});
