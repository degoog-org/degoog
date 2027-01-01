import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Hono } from "hono";
import {
  getAllCommandTranslators,
  getCommandRegistry,
  initPlugins,
  matchBangCommand,
} from "../../src/server/extensions/commands/registry";
import { browserContext } from "../../src/client/toolkit/context";
import { onSide } from "../../src/server/extensions/deprecated/side";
import { initInterceptors } from "../../src/server/extensions/interceptors/registry";
import {
  initPluginRoutes,
  listPluginRouteEntries,
} from "../../src/server/extensions/plugin-routes/registry";
import {
  findOptionsProvider,
  getExtensionMetaGroups,
} from "../../src/server/extensions/resolve";
import { initSearchResultTabs } from "../../src/server/extensions/search-result-tabs/registry";
import { initSlotPlugins } from "../../src/server/extensions/slots/registry";
import { registerSearchTabsRoutes } from "../../src/server/routes/search/search-tabs-route";
import { prunePluginAssets } from "../../src/server/utils/extension-support/plugin-assets";
import { compileLexicons } from "../../src/server/utils/extension-support/translation-circuit";
import { clearPluginSettingsCache } from "../../src/server/utils/settings/plugin-settings";
import {
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const CITY = {
  key: "city",
  label: "City",
  type: "text",
  description: "Where",
  placeholder: "London",
};
const SHORT = {
  name: "Salut",
  description: "Dit bonjour",
  settings: {
    city: { label: "Ville", description: "Lieu", placeholder: "Paris" },
  },
  api: { hello: "Dit bonjour par l'API" },
  hi: "Bonjour",
};
const { hi, ...long } = SHORT;

const COMMAND = (name: string): string =>
  `command: { trigger: "${name}", execute: (args, { t }) => <p>{t(args)}</p> }`;
const SLOT = `slot: { position: "above-results", trigger: () => false, execute: () => null }`;
const ROUTE = `routes: [{ method: "get", path: "/hi", doc: { summary: "api.hello" }, handler: () => new Response() }]`;

const extension = (name: string, parts: string, more = ""): string => `
import { extension } from "degoog";
export default extension({
  ${more}
  name: "${name}",
  description: "Says hello",
  settingsSchema: [${JSON.stringify(CITY)}],
  ${parts}
});`;

const OLD = `
const hello = {
  name: "old", description: "Old hello", trigger: "old",
  settingsSchema: [${JSON.stringify(CITY)}],
  execute: async (args) => ({ title: "", html: hello.t(args, undefined, "fr") }),
};
export default hello;
export const routes = [{ method: "get", path: "/hi", doc: { summary: "api.hello" }, handler: () => new Response() }];`;

const fr = (words: object): string => JSON.stringify(words);
const CHOICES = {
  key: "sort",
  label: "Sort",
  type: "select",
  options: ["n", "d", "t"],
  optionLabels: ["name", "date", "description"],
};
const GROUPED = {
  key: "device",
  label: "Device",
  type: "select",
  options: ["wasm", "q8"],
  optionLabels: ["options.device.wasm", "q8"],
  fieldset: "fieldsets.ranking",
  optionsFrom: {
    dependsOn: ["sort"],
    refreshLabel: "options.find",
    emptyHint: "options.empty",
  },
};
const SORTING = {
  name: "Tri",
  description: "Cherche",
  date: "Jour",
  fieldsets: { ranking: "Classement" },
  options: {
    device: { wasm: "Processeur" },
    find: "Chercher",
    empty: "Rien ici",
  },
};
const OLD_SORTING = `
export default {
  name: "old-sorting", description: "Sorts", trigger: "oldsorting",
  settingsSchema: ${JSON.stringify([CHOICES, GROUPED])},
  execute: async () => ({ title: "", html: "" }),
};`;
const NEW_SORTING = `
import { extension } from "degoog";
export default extension({
  name: "sorting",
  settingsSchema: ${JSON.stringify([CHOICES, GROUPED])},
  command: { trigger: "sorting", execute: () => null },
});`;

const tabs = new Hono();
registerSearchTabsRoutes(tabs);

let folders: PluginFolders;

const metaOf = async (id: string, locale = "fr") =>
  Object.values(await onSide("new", () => getExtensionMetaGroups(locale)))
    .flat()
    .find((meta) => meta.id === id);

const shown = async (id: string, locale?: string) => {
  const meta = await metaOf(id, locale);
  const field = meta?.settingsSchema.find(({ key }) => key === "city");
  return [
    meta?.displayName,
    meta?.description,
    field?.label,
    field?.description,
    field?.placeholder,
  ];
};

const say = async (query: string): Promise<string> => {
  const match = matchBangCommand(query);
  if (match?.type !== "command") throw new Error(`${query} is no command`);
  return (
    await match.command.execute(match.args, {
      authenticated: false,
      locale: "fr",
    })
  ).html.replace(/<[^>]*>/g, "");
};

const routeText = (folder: string, key: string): string =>
  String(
    listPluginRouteEntries()
      .find(({ pluginId }) => pluginId === folder)
      ?.routes[0].t?.(key, undefined, "fr"),
  );

beforeAll(async () => {
  folders = await openPluginFolders();
  clearPluginSettingsCache();
  await folders.write({
    "sorting/index.jsx": NEW_SORTING,
    "sorting/locales/fr.json": fr(SORTING),
    "old-sorting/index.js": OLD_SORTING,
    "old-sorting/locales/fr.json": fr(SORTING),
    "short/index.jsx": extension("short", `${COMMAND("short")}, ${ROUTE}`),
    "short/locales/fr.json": fr(SHORT),
    "both/index.jsx": extension("both", `${COMMAND("both")}, ${SLOT}`),
    "both/locales/fr.json": fr(SHORT),
    "store-long/index.jsx": extension(
      "long",
      `${COMMAND("long")}, ${SLOT}, ${ROUTE}`,
    ),
    "store-long/locales/fr.json": fr({ "long-slot": long, hi }),
    "bare-slot/index.jsx": extension("bare", `${COMMAND("bare")}, ${SLOT}`),
    "bare-slot/locales/fr.json": fr({ "bare-slot": SHORT }),
    "store-tail-slot/index.jsx": extension(
      "tail",
      `${COMMAND("tail")}, ${SLOT}`,
    ),
    "store-tail-slot/locales/fr.json": fr({ "tail-slot": SHORT }),
    "named/index.jsx": extension("named", COMMAND("named"), `id: "own-id",`),
    "named/locales/fr.json": fr({ "own-id": long, hi }),
    "listens/index.jsx": extension(
      "listens",
      `interceptor: { intercept: async (query) => ({ query }) }`,
    ),
    "listens/locales/fr.json": fr(SHORT),
    "asks/index.jsx": extension(
      "asks",
      COMMAND("asks"),
      `getFieldOptions: (key, values, signal, ctx) => ({ options: [], notice: [key, values.city, signal?.aborted, ctx.t("hi"), ctx.settings.city].join("|") }),`,
    ),
    "asks/locales/fr.json": fr({ "asks-command": SHORT }),
    "looks/index.jsx": extension(
      "looks",
      `tab: { executeSearch: async () => ({ results: [] }) }`,
    ),
    "looks/locales/fr.json": fr(SHORT),
    "shelf/index.jsx": extension(
      "shelf",
      `tab: { name: "Books", executeSearch: async () => ({ results: [] }) }`,
    ),
    "shelf/locales/fr.json": fr(SHORT),
    "half/index.jsx": extension("half", COMMAND("half")),
    "half/locales/en.json": fr({
      "half-command": { name: "Hello" },
      settings: "Settings",
    }),
    "half/locales/fr.json": fr({ description: SHORT.description }),
    "old/index.js": OLD,
    "old/locales/fr.json": fr(SHORT),
  });
  await initSlotPlugins();
  await initPlugins();
  await initInterceptors();
  await initSearchResultTabs();
  await initPluginRoutes();
});

afterAll(async () => {
  await folders.close();
  prunePluginAssets(folders.dir);
});

const FRENCH = ["Salut", "Dit bonjour", "Ville", "Lieu", "Paris"];

describe("name, description and settings", () => {
  test.each([
    ["at the top of the file", "short-command"],
    ["once, for a command and a slot", "both-command"],
    ["in the long form, under another part's name", "store-long-command"],
    ["in the long form, in a folder that ends in -slot", "bare-slot-command"],
    [
      "in the long form, in a folder the store named",
      "store-tail-slot-command",
    ],
    ["in the long form, under an id of its own", "own-id"],
    ["for an interceptor", "interceptor-listens"],
    ["for a tab, which has no description there", "looks-tab"],
  ])("%s", async (_name, id) => {
    const [name, description, ...settings] = await shown(id);
    expect([name, ...settings]).toEqual([FRENCH[0], ...FRENCH.slice(2)]);
    expect(description).toBe(id === "looks-tab" ? "" : FRENCH[1]);
  });

  test("each from the best file that has it, and the code for the rest", async () => {
    expect(await shown("half-command")).toEqual([
      "Hello",
      "Dit bonjour",
      "City",
      "Where",
      "London",
    ]);
    expect(await shown("short-command", "de")).toEqual([
      "short",
      "Says hello",
      "City",
      "Where",
      "London",
    ]);
  });

  test("in the list of commands and above the results", async () => {
    expect(
      getCommandRegistry("fr").find(({ trigger }) => trigger === "short"),
    ).toMatchObject({ name: "Salut", description: "Dit bonjour" });
    const match = matchBangCommand("!both hi");
    if (match?.type !== "command") throw new Error("no command");
    expect(
      (
        await match.command.execute("hi", {
          authenticated: false,
          locale: "fr",
        })
      ).title,
    ).toBe("Salut");
  });

  test("on a tab, unless the tab has a name of its own", async () => {
    const response = await tabs.request("/api/search-tabs", {
      headers: { "accept-language": "fr" },
    });
    const names = (
      (await response.json()) as { tabs: { name: string }[] }
    ).tabs.map(({ name }) => name);
    expect(names).toContain("Salut");
    expect(names).toContain("Books");
  });
});

test("t() finds a text in both forms, whichever the file has", async () => {
  for (const key of [
    "api.hello",
    "short-command.api.hello",
    "short-slot.api.hello",
  ]) {
    expect(await say(`!short ${key}`)).toBe(SHORT.api.hello);
  }
  for (const key of [
    "api.hello",
    "long-slot.api.hello",
    "store-long-command.api.hello",
  ]) {
    expect(await say(`!long ${key}`)).toBe(SHORT.api.hello);
  }
  for (const key of ["hi", "bare-slot.hi"])
    expect(await say(`!bare ${key}`)).toBe(SHORT.hi);
  for (const key of ["hi", "tail-slot.hi", "store-tail-slot.hi"])
    expect(await say(`!tail ${key}`)).toBe(SHORT.hi);
  expect(await say("!half settings")).toBe("Settings");
  expect(await say("!short nothing.here")).toBe("nothing.here");
});

describe("in the browser", () => {
  const before = globalThis.window;
  afterAll(() => {
    globalThis.window = before;
  });

  const browserT = async (folder: string) => {
    const namespace = `commands/${folder}-command`;
    const page = {
      __DEGOOG_T__: compileLexicons(getAllCommandTranslators(), "fr"),
    } as unknown as Window & typeof globalThis;
    new Function("window", await Bun.file("src/public/t.js").text())(page);
    globalThis.window = page;
    return browserContext({ base: "", folder, namespace }).t;
  };

  test.each([
    ["short", ["hi", "short-command.hi", "short-slot.hi"]],
    ["bare-slot", ["hi", "bare-slot.hi", "bare-slot-command.hi"]],
    ["store-tail-slot", ["hi", "tail-slot.hi", "store-tail-slot.hi"]],
    ["store-long", ["hi", "long-slot.hi", "store-long-command.hi"]],
  ])(
    "t() finds the same texts in %s as on the server",
    async (folder, keys) => {
      const t = await browserT(folder);
      for (const key of keys) expect(t(key)).toBe(SHORT.hi);
      for (const key of ["nothing.here", `${keys[1]}.nope`, "other-command.hi"])
        expect(t(key)).toBe(key);
    },
  );
});

test("a setting that asks for its choices gets ctx too, in the admin's language", async () => {
  const ask = async (locale?: string) =>
    (
      await findOptionsProvider("asks-command", "city", locale)?.(
        "city",
        { city: "Rome" },
        AbortSignal.timeout(900),
      )
    )?.notice;
  expect(await ask("fr")).toBe("city|Rome|false|Bonjour|");
  expect(await ask()).toBe("city|Rome|false|Bonjour|");
});

test("the texts of a route", () => {
  expect(routeText("short", "api.hello")).toBe(SHORT.api.hello);
  expect(routeText("store-long", "api.hello")).toBe(SHORT.api.hello);
});

test("an old plugin still has to write the long form", async () => {
  expect(await shown("old-command")).toEqual([
    "old",
    "Old hello",
    "City",
    "Where",
    "London",
  ]);
  expect(await say("!old old-command.api.hello")).toBe("old-command.api.hello");
  expect(await say("!old api.hello")).toBe(SHORT.api.hello);
});

test("choices written as keys are translated in new extensions only, and a word without a dot never is", async () => {
  const fields = async (id: string) =>
    (await metaOf(id))?.settingsSchema.filter(
      ({ key }) => key === "sort" || key === "device",
    );

  expect(await fields("sorting-command")).toMatchObject([
    { optionLabels: ["name", "date", "description"] },
    {
      optionLabels: ["Processeur", "q8"],
      fieldset: "Classement",
      optionsFrom: { refreshLabel: "Chercher", emptyHint: "Rien ici" },
    },
  ]);
  expect(await fields("old-sorting-command")).toMatchObject([CHOICES, GROUPED]);
});
