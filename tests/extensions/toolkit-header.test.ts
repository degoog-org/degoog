import { afterAll, beforeAll, beforeEach, expect, spyOn, test } from "bun:test";
import { dressLikeCog } from "../../src/client/toolkit/header-look";
import { onSide } from "../../src/server/extensions/deprecated/side";
import {
  getSlotPlugins,
  initSlotPlugins,
} from "../../src/server/extensions/slots/registry";
import { placeOf } from "../../src/server/extensions/toolkit/parts";
import { placeHeaderSlots } from "../../src/server/render/header-slots";
import { placeHomeSlots } from "../../src/server/render/home-slots";
import { prunePluginAssets } from "../../src/server/utils/extension-support/plugin-assets";
import { logger } from "../../src/server/utils/logger";
import {
  clearPluginSettingsCache,
  setSettings,
} from "../../src/server/utils/settings/plugin-settings";
import {
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const COG = '<a id="nav-settings-top">cog</a>';
const RESULTS_COG = '<a id="nav-settings-results">cog</a>';
const IN_A_ROW = `<header><div class="header-right">${COG}</div></header><main id="main-home"></main>`;
const ON_ITS_OWN = `<div id="results-header"><form></form>${RESULTS_COG}</div>`;
const WITHOUT_COG = "<header></header>";

const warn = spyOn(logger, "warn").mockImplementation(() => {});
let folders: PluginFolders;

const place = (html: string, nojs = false): Promise<string> =>
  onSide("new", () => placeHeaderSlots(html, { authenticated: false, nojs }));

const box = (name: string): string =>
  `<div data-ext="${name}"><b>${name}</b></div>`;

const slot = (name: string, execute: string, more = ""): string => `
import { extension } from "degoog";
export default extension({ name: "${name}", slot: { position: "header", ${more} execute: ${execute} } });`;

beforeAll(async () => {
  folders = await openPluginFolders();
  clearPluginSettingsCache();
  await folders.write({
    "first/index.jsx": slot(
      "first",
      "() => <b>first</b>",
      "supportsNojs: false,",
    ),
    "second/index.jsx": slot("second", "() => <b>second</b>"),
    "broken/index.jsx": slot("broken", `() => { throw new Error("made up"); }`),
    "slow/index.jsx": slot("slow", "() => new Promise(() => {})"),
  });
  await initSlotPlugins();
});

beforeEach(() => void warn.mockClear());

afterAll(async () => {
  await folders.close();
  prunePluginAssets(folders.dir);
  warn.mockRestore();
});

test("buttons come before a cog that shares its row", async () => {
  const tools = `<div class="degoog-header-tools apps-pocket-wrapper theme-picker-wrapper">${box("first")}${box("second")}</div>`;
  expect(await place(IN_A_ROW)).toBe(IN_A_ROW.replace(COG, `${tools}${COG}`));
});

test("a cog on its own above the results goes in the row, as the last one", async () => {
  const tools = `<div class="degoog-header-tools apps-pocket-wrapper theme-picker-wrapper">${box("first")}${box("second")}${RESULTS_COG}</div>`;
  expect(await place(ON_ITS_OWN)).toBe(ON_ITS_OWN.replace(RESULTS_COG, tools));
});

test("both headers a page keeps in a template get them", async () => {
  const page = `<template id="a">${IN_A_ROW}</template><template id="b"><form></form>${RESULTS_COG}</template>`;
  const buttons = `${box("first")}${box("second")}`;
  expect(await place(page)).toBe(
    page
      .replace(
        COG,
        `<div class="degoog-header-tools apps-pocket-wrapper theme-picker-wrapper">${buttons}</div>${COG}`,
      )
      .replace(
        RESULTS_COG,
        `<div class="degoog-header-tools apps-pocket-wrapper theme-picker-wrapper">${buttons}${RESULTS_COG}</div>`,
      ),
  );
});

test("one that throws or takes too long is left out and told", async () => {
  await place(IN_A_ROW);
  const told = warn.mock.calls.map(([, text]) => text);
  expect(told).toContain("slow-slot is not in the header");
  expect(
    JSON.stringify(warn.mock.calls.map((call) => call.map(String))),
  ).toContain("made up");
});

test("a page without scripts only gets the ones made for it", async () => {
  expect(await place(IN_A_ROW, true)).toBe(
    IN_A_ROW.replace(
      COG,
      `<div class="degoog-header-tools apps-pocket-wrapper theme-picker-wrapper">${box("second")}</div>${COG}`,
    ),
  );
});

test("the browser gives the buttons of a component the same classes", () => {
  const button = (name: string) => {
    const classes = new Set([name]);
    return {
      classes,
      classList: {
        contains: (each: string) => classes.has(each),
        add: (...more: string[]) => more.forEach((each) => classes.add(each)),
      },
    };
  };
  const icon = button("degoog-icon-btn");
  const plain = button("degoog-btn");
  const part = (isInHeader: boolean) =>
    ({
      matches: () => isInHeader,
      closest: () => ({ getAttribute: () => "header-link theme-tool" }),
      children: [icon, plain],
    }) as unknown as Element;
  dressLikeCog(part(false));
  expect([...icon.classes]).toEqual(["degoog-icon-btn"]);
  dressLikeCog(part(true));
  expect([...icon.classes]).toEqual([
    "degoog-icon-btn",
    "header-link",
    "theme-tool",
  ]);
  expect([...plain.classes]).toEqual(["degoog-btn"]);
});

test("a page without a cog stays as it is", async () => {
  expect(await place(WITHOUT_COG)).toBe(WITHOUT_COG);
});

test("they never show on the home page or between the results", async () => {
  expect(
    await onSide("new", () =>
      placeHomeSlots(IN_A_ROW, { authenticated: false }),
    ),
  ).toBe(IN_A_ROW);
  const shown = await onSide("new", () =>
    Promise.all(
      getSlotPlugins()
        .filter(placeOf)
        .map((each) => each.trigger("anything")),
    ),
  );
  expect(shown).toEqual([false, false, false, false]);
});

test("with all of them off the page is the same", async () => {
  for (const name of ["first", "second", "broken", "slow"])
    await setSettings(`${name}-slot`, { disabled: "true" });
  expect(await place(IN_A_ROW)).toBe(IN_A_ROW);
});

test("icon buttons look like the cog of the theme, and keep what is only for the cog off", async () => {
  await folders.write({
    "buttons/index.jsx": `
import { extension, Button, Popover } from "degoog";
export default extension({ name: "buttons", slot: { position: "header", execute: () => (
  <><Button variant="icon" class="own">a</Button><Button>b</Button><Popover icon="x" label="c"><Button variant="icon">d</Button></Popover></>
) } });`,
  });
  await initSlotPlugins();
  const cog = (classes: string): string =>
    `<div class="header-right"><a class="${classes}" id="nav-settings-top">cog</a></div>`;
  const classesIn = (html: string): string[] =>
    [...html.matchAll(/<button[^>]*class="([^"]*)"/g)].map(
      ([, classes]) => classes,
    );
  const dressed = await place(
    cog("header-link  settings-gear theme-tool degoog-icon-btn--results-gear"),
  );
  expect(classesIn(dressed)).toEqual([
    "degoog-icon-btn own header-link theme-tool",
    "btn btn--secondary degoog-btn degoog-btn--secondary",
    "degoog-icon-btn header-link theme-tool",
    "degoog-icon-btn",
  ]);
  expect(dressed).toContain(
    '<div class="degoog-header-tools apps-pocket-wrapper theme-picker-wrapper" data-cog-look="header-link theme-tool">',
  );
});
