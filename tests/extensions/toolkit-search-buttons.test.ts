import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { Hono } from "hono";
import { initPlugins } from "../../src/server/extensions/commands/registry";
import { initPluginRoutes } from "../../src/server/extensions/plugin-routes/registry";
import { initSearchBarActions } from "../../src/server/extensions/search-bar/registry";
import extensionRoutes from "../../src/server/routes/extensions/extensions";
import searchBar from "../../src/server/routes/search/search-bar";
import { applyPagePlaceholders } from "../../src/server/routes/pages/render";
import type {
  SearchBarAction,
  Translate,
} from "../../src/server/types/extension";
import { prunePluginAssets } from "../../src/server/utils/extension-support/plugin-assets";
import { logger } from "../../src/server/utils/logger";
import {
  clearPluginSettingsCache,
  setSettings,
} from "../../src/server/utils/settings/plugin-settings";
import {
  SEARCH_BAR_ACTION_EVENT,
  type SearchBarActionClick,
} from "../../src/shared/search-bar-action";
import {
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const define = (body: string, after = ""): string =>
  `import { extension } from "degoog";\nexport default extension({ ${body} });\n${after}`;
const mic = (body: string): string =>
  define(`name: "x", searchButtons: [{ id: "mic", ${body} }]`);

const app = new Hono().route("/", searchBar).route("/", extensionRoutes);
const t = ((key: string) => key) as Translate;

let folders: PluginFolders;
const warn = spyOn(logger, "warn").mockImplementation(() => {});

const told = (folder: string): string[] =>
  warn.mock.calls
    .map((args) => args.map(String).join(" "))
    .filter((line) => line.includes(folder));

const buttons = async (
  folder: string,
  language = "en",
): Promise<Partial<SearchBarAction>[]> => {
  const response = await app.request("/api/search-bar/actions", {
    headers: { "Accept-Language": language },
  });
  const { actions } = (await response.json()) as { actions: SearchBarAction[] };
  return actions.filter(({ id }) => id.startsWith(`${folder}-`));
};

beforeAll(async () => {
  folders = await openPluginFolders();
  clearPluginSettingsCache();
  await folders.write({
    "voice/index.jsx": define(
      `name: "Voice search", searchButtons: [{ id: "mic", icon: "mic.svg" }]`,
    ),
    "voice/mic.svg": "<svg/>",
    "voice/page.client.js": `export default (ctx) => ctx.onSearchButton("mic", ({ input, button }) => heard.push(input.value, button.title));`,
    "voice/locales/it.json": `{ "name": "Ricerca vocale" }`,
    "help/index.jsx": define(
      `name: "Help", settingsSchema: [{ key: "text", label: "Text", type: "text" }], searchButtons: (ctx) => [
        { id: "bang", label: "Help", bang: "!help" },
        ctx.settings.text && { id: "own", label: ctx.settings.text, icon: "map", url: ctx.routeUrl("page") },
        { id: "bad", label: "Bad", url: "javascript:alert(1)" },
      ]`,
    ),
    "help/locales/it.json": `{ "searchButtons": { "bang": { "label": "Aiuto" } } }`,
    "slotted/index.jsx": define(
      `name: "S", slot: { position: "home", execute: () => null }, searchButtons: [{ id: "a", url: "https://a.example" }]`,
    ),
    "fails/index.jsx": define(
      `name: "F", searchButtons: () => { throw new Error("Zzyzx"); }`,
    ),
    "silent/index.jsx": mic(`label: "A"`),
    "twice/index.jsx": define(
      `name: "T", searchButtons: [{ id: "a", bang: "a" }, { id: "a", bang: "b" }]`,
    ),
    "both/index.jsx": mic(`bang: "a", url: "/a"`),
    "loose/index.jsx": define(
      `name: "L"`,
      `export const searchBarActions = [{ id: "a", label: "A", type: "custom" }];`,
    ),
    "old/index.js": `export const searchBarActions = [{ id: "a", label: "A", type: "bang", trigger: "a" }];`,
  });
  await initPlugins();
  await initSearchBarActions();
  await initPluginRoutes();
});

afterAll(async () => {
  warn.mockRestore();
  await folders.close();
  prunePluginAssets(folders.dir);
});

describe("searchButtons", () => {
  test("an icon button is called after the extension, in the visitor's language", async () => {
    const button = {
      id: "voice-mic",
      extension: "voice",
      label: "",
      title: "Voice search",
      type: "custom" as const,
    };
    expect(await buttons("voice")).toEqual([
      { ...button, icon: expect.stringMatching(/\/voice\/mic\.svg$/) },
    ]);
    expect((await buttons("voice", "it"))[0].title).toBe("Ricerca vocale");
  });

  test("a label comes from the language files, a function gets ctx, and what it leaves out isn't there", async () => {
    expect((await buttons("help", "it")).map(({ label }) => label)).toEqual([
      "Aiuto",
      "Bad",
    ]);
    expect((await buttons("help"))[0]).toMatchObject({
      label: "Help",
      type: "bang",
      trigger: "help",
    });
    await setSettings("help-command", { text: "Mine" });
    expect((await buttons("help"))[1]).toMatchObject({
      title: "Mine",
      label: "",
      iconName: "map",
      type: "navigate",
      url: "/api/plugin/~help/page",
    });
  });

  test("a script address never gets through", async () => {
    expect(
      (await buttons("help")).find(({ id }) => id === "help-bad"),
    ).toMatchObject({ url: "" });
  });

  test("goes away with the extension, whatever else that has", async () => {
    expect(await buttons("slotted")).toHaveLength(1);
    const { plugins } = (await (
      await app.request("/api/extensions")
    ).json()) as { plugins: { id: string; displayName: string }[] };
    expect(
      plugins.find(({ displayName }) => displayName === "Voice search"),
    ).toMatchObject({
      id: "voice-command",
      pluginType: "searchBarAction",
    });
    await setSettings("voice-command", { disabled: "true" });
    expect(await buttons("voice")).toEqual([]);
    await setSettings("voice-command", { disabled: "" });
  });

  test("a click reaches the page script of its own extension", async () => {
    const html = await applyPagePlaceholders(
      "<head>__PLUGIN_ASSETS__</head>",
      t,
      { locale: "en", theme: null },
    );
    const src = html.match(/src="([^"]+\/voice\/page\.client\.js[^"]*)"/)![1];
    const window = new EventTarget();
    const heard: string[] = [];
    new Function("window", "heard", await (await app.request(src)).text())(
      window,
      heard,
    );
    const click = (actionId: string): boolean =>
      window.dispatchEvent(
        new CustomEvent(SEARCH_BAR_ACTION_EVENT, {
          detail: {
            actionId,
            input: { value: "cats" },
            button: { title: "Voice" },
          } as unknown as SearchBarActionClick,
        }),
      );
    click("other-mic");
    click("voice-mic");
    expect(heard).toEqual(["cats", "Voice"]);
  });

  test("a function that fails says so once, without the error's text, and leaves the other extensions", async () => {
    for (const _time of [1, 2]) expect(await buttons("fails")).toEqual([]);
    expect(told("fails")).toEqual([
      expect.stringMatching(
        /fails: searchButtons failed with an Error at index\.jsx:2, so there are none/,
      ),
    ]);
  });

  test("mistakes are told with what to do, and the other buttons stay", async () => {
    expect((await buttons("twice")).map(({ trigger }) => trigger)).toEqual([
      "a",
    ]);
    expect(await buttons("both")).toEqual([]);
    expect(told("silent").join()).toContain(
      'the search button "mic" does nothing when clicked',
    );
    expect(told("twice").join()).toContain(
      'two search buttons have the id "a"',
    );
    expect(told("both").join()).toContain("needs a bang or a url, not both");
    expect(told("loose").join()).toContain(
      "Put searchButtons inside extension({ ... })",
    );
  });

  test("old plugins answer what they always did", async () => {
    const [{ t: _t, ...button }] = (await buttons(
      "old",
    )) as (Partial<SearchBarAction> & { t?: unknown })[];
    expect(button).toEqual({
      id: "old-a",
      label: "A",
      type: "bang",
      trigger: "a",
    });
  });
});
