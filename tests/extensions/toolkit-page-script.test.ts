import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { Hono } from "hono";
import { initPlugins } from "../../src/server/extensions/commands/registry";
import { onSide, type Side } from "../../src/server/extensions/deprecated/side";
import extensionRoutes from "../../src/server/routes/extensions/extensions";
import { applyPagePlaceholders } from "../../src/server/routes/pages/render";
import type { Translate } from "../../src/server/types/extension";
import { logger } from "../../src/server/utils/logger";
import {
  clearPluginSettingsCache,
  setSettings,
} from "../../src/server/utils/settings/plugin-settings";
import {
  SEARCH_START_EVENT,
  type SearchStart,
} from "../../src/shared/search-start";
import {
  oldCommand,
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const PAGE = "<html><head>__PLUGIN_ASSETS__</head></html>";
const LISTENS = `
import { isBang } from "./lib/words.client.js";
export default ({ onSearch, routeUrl, t }) => {
  onSearch(({ query, redirect }) => {
    if (isBang(query)) redirect(routeUrl("go?q=" + encodeURIComponent(query)));
    if (query === "script") {
      try { redirect("javascript:alert(1)"); } catch (err) { heard.push(err.message); }
    }
    if (query === "app") redirect("notes://search?q=cats");
  });
  onSearch(({ query }) => { heard.push(query + t("bye")); });
};`;

const app = new Hono().route("/", extensionRoutes);
const t = ((key: string) => key) as Translate;
const view = { locale: "en", theme: null };
const page = (side: Side): Promise<string> =>
  onSide(side, () => applyPagePlaceholders(PAGE, t, view));
const scripts = (html: string): string[] =>
  [...html.matchAll(/<script type="module" src="([^"]+)"/g)].map(
    ([, src]) => src,
  );

const newPlugin = (name: string): string =>
  `import { extension } from "degoog";\nexport default extension({ name: "${name}", command: { trigger: "${name}", execute: () => "a" } });`;

interface FakePage {
  search: (query: string, replace?: boolean) => boolean;
  visited: string[];
  heard: string[];
}

const open = (code: string): FakePage => {
  const window = Object.assign(new EventTarget(), {
    scopedT: () => (key: string) => ` ${key}`,
  });
  const visited: string[] = [];
  const heard: string[] = [];
  const location = {
    href: "https://search.example/search",
    assign: (url: string) => visited.push(`open ${url}`),
    replace: (url: string) => visited.push(`instead ${url}`),
  };
  new Function("window", "location", "heard", code)(window, location, heard);
  const search = (query: string, replace = false): boolean =>
    window.dispatchEvent(
      new CustomEvent<SearchStart>(SEARCH_START_EVENT, {
        cancelable: true,
        detail: { query, type: "web", replace },
      }),
    );
  return { search, visited, heard };
};

let folders: PluginFolders;
const warn = spyOn(logger, "warn").mockImplementation(() => {});

beforeAll(async () => {
  folders = await openPluginFolders();
  clearPluginSettingsCache();
  await folders.write({
    "both/index.js": oldCommand("both", "old"),
    "both/script.js": "old();",
    "both/index.jsx": newPlugin("both"),
    "both/page.client.jsx": LISTENS,
    "both/lib/words.client.js": `export const isBang = (q) => q.startsWith("!!");`,
    "off/index.jsx": newPlugin("off"),
    "off/page.client.js": "export default () => {};",
    "secret/index.jsx": newPlugin("secret"),
    "secret/key.js": `export const key = "hidden";`,
    "secret/page.client.js": `import { key } from "./key.js";\nexport default () => key;`,
    "typo/index.jsx": newPlugin("typo"),
    "typo/page.client.js": "export default () => {;",
  });
  await initPlugins();
  await setSettings("off-command", { disabled: "true" });
});

afterAll(async () => {
  warn.mockRestore();
  await folders.close();
});

const codeOf = async (src: string): Promise<string> =>
  (await app.request(src)).text();

describe("page.client.jsx", () => {
  test("is on every page of a theme for the new plugin, and the old script.js on the others", async () => {
    expect(scripts(await page("new"))).toEqual([
      expect.stringMatching(/^\/extensions\/both\/page\.client\.js\?v=\w+$/),
    ]);
    expect(scripts(await page("old"))).toEqual([
      expect.stringMatching(/^\/plugins\/both\/script\.js\?v=\w+$/),
    ]);
  });

  test("is cached for good, until something in it changes", async () => {
    const [src] = scripts(await page("new"));
    const response = await app.request(src);
    expect(response.headers.get("content-type")).toContain(
      "application/javascript",
    );
    expect(response.headers.get("cache-control")).toContain("immutable");
    await folders.write({
      "both/lib/words.client.js": `export const isBang = (q) => q.startsWith("!!") && q.length > 2;`,
    });
    const [changed] = scripts(await page("new"));
    expect(changed).not.toBe(src);
    expect(await codeOf(changed)).toContain("length>2");
  });

  test("says nothing about where it lives on the server", async () => {
    const [src] = scripts(await page("new"));
    expect(await codeOf(src)).not.toContain(folders.dir.split("/").at(-2)!);
  });

  test("takes over a search, and leaves the others alone", async () => {
    const [src] = scripts(await page("new"));
    const { search, visited, heard } = open(await codeOf(src));
    expect(search("cats")).toBe(true);
    expect(search("!!wiki cats")).toBe(false);
    expect(search("!!wiki dogs", true)).toBe(false);
    expect(visited).toEqual([
      "open https://search.example/api/plugin/~both/go?q=!!wiki%20cats",
      "instead https://search.example/api/plugin/~both/go?q=!!wiki%20dogs",
    ]);
    expect(heard).toEqual(["cats bye"]);
  });

  test("can open another app, but runs no script", async () => {
    const [src] = scripts(await page("new"));
    const { search, visited, heard } = open(await codeOf(src));
    expect(search("app")).toBe(false);
    expect(search("script")).toBe(true);
    expect(visited).toEqual(["open notes://search?q=cats"]);
    expect(heard[0]).toStartWith("redirect() takes web addresses");
  });

  test("can't import what stays on the server", async () => {
    await page("new");
    const line = warn.mock.calls.find((args) =>
      String(args[1]).includes("secret/page.client.js"),
    );
    expect(Bun.inspect(line?.[2])).toContain("./key.js stays on the server");
    expect(
      (await app.request("/extensions/secret/page.client.js")).status,
    ).toBe(404);
  });

  test("with a mistake in it is left out, and the log says where", async () => {
    const line = warn.mock.calls.find((args) =>
      String(args[1]).includes("typo/page.client.js"),
    );
    expect(Bun.inspect(line?.[2])).toContain("typo/page.client.js:1");
  });
});
