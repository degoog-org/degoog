import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { Hono } from "hono";
import {
  initPlugins,
  matchBangCommand,
} from "../../src/server/extensions/commands/registry";
import { onSide, type Side } from "../../src/server/extensions/deprecated/side";
import { renderNojsCommand } from "../../src/server/nojs/commands/commands";
import { buildNojsDocument } from "../../src/server/nojs/render";
import extensionRoutes from "../../src/server/routes/extensions/extensions";
import { applyPagePlaceholders } from "../../src/server/routes/pages/render";
import type { Translate } from "../../src/server/types/extension";
import { logger } from "../../src/server/utils/logger";
import {
  clearPluginSettingsCache,
  setSettings,
} from "../../src/server/utils/settings/plugin-settings";
import {
  oldCommand,
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const PAGE = `<html><head><link rel="stylesheet" href="/public/themes/degoog-theme/style.css">__THEME_CSS__ __PLUGIN_ASSETS__ __CUSTOM_CSS__</head></html>`;
const OLD_STYLES = "/api/plugins/styles.css";

const app = new Hono().route("/", extensionRoutes);
const t = ((key: string) => key) as Translate;
const view = { locale: "en", theme: null };

const stylesheets = (html: string): string[] =>
  [...html.matchAll(/<link rel="stylesheet" href="([^"?]+)/g)]
    .map(([, href]) => href)
    .filter((href) => !/\/style\/|fontawesome|nojs/.test(href));

const page = (side: Side): Promise<string> =>
  onSide(side, () => applyPagePlaceholders(PAGE, t, view));

const newPlugin = (name: string): string =>
  `import { extension } from "degoog";\nexport default extension({ name: "${name}", command: { trigger: "${name}", execute: () => <b>new</b> } });`;

let folders: PluginFolders;
const warn = spyOn(logger, "warn").mockImplementation(() => {});

beforeAll(async () => {
  folders = await openPluginFolders();
  clearPluginSettingsCache();
  await folders.write({
    "both/index.js": oldCommand("both", "old"),
    "both/style.css": ".old {}",
    "both/index.jsx": newPlugin("both"),
    "both/index.css": ".new {}",
    "both/page.css": "body {}",
    "broken/deprecated/index.js": oldCommand("broken", "old"),
    "broken/index.jsx": newPlugin("broken"),
    "broken/index.css": ".never-closed {",
  });
  await initPlugins();
});

afterAll(async () => {
  warn.mockRestore();
  await folders.close();
});

describe("where the css of a new extension goes", () => {
  test("its own css before the theme, its page css where plugins have always had theirs", async () => {
    expect(stylesheets(await page("new"))).toEqual([
      "/public/themes/degoog-theme/style.css",
      "/public/toolkit.css",
      "/extensions/styles.css",
      "/extensions/page.css",
    ]);
  });

  test("a page with only old plugins on it links what it always did", async () => {
    expect(stylesheets(await page("old"))).toEqual([
      "/public/themes/degoog-theme/style.css",
      OLD_STYLES,
    ]);
  });

  test("without JavaScript too, and nothing of an old plugin there, as before", async () => {
    const document = (side: Side): Promise<string | null> =>
      onSide(side, () => buildNojsDocument("", view, ""));
    const ours = (html: string | null): string[] =>
      stylesheets(html ?? "").filter((href) => !href.includes("degoog-theme"));
    expect(ours(await document("new"))).toEqual([
      "/public/toolkit.css",
      "/extensions/styles.css",
      "/extensions/page.css",
    ]);
    expect(ours(await document("old"))).toEqual([]);
  });

  test("a file with a stray brace is left out, and the others still load", async () => {
    const css = await (await app.request("/extensions/styles.css")).text();
    expect(css.trim()).toBe(
      `.new:where([data-ext="both"], [data-ext="both"] *) {}`,
    );
    expect(
      warn.mock.calls.some((args) =>
        String(args[1]).includes("broken/index.css"),
      ),
    ).toBe(true);
    expect(
      (await (await app.request("/extensions/page.css")).text()).trim(),
    ).toBe("body {}");
  });

  test("a plugin that is turned off takes its css with it", async () => {
    await setSettings("both-command", { disabled: "true" });
    expect(await (await app.request("/extensions/styles.css")).text()).toBe("");
    await setSettings("both-command", { disabled: "" });
  });
});

describe("a command without JavaScript", () => {
  const run = (side: Side): ReturnType<typeof renderNojsCommand> =>
    onSide(side, () => {
      const match = matchBangCommand("!both");
      if (match?.type !== "command") throw new Error("no command");
      return renderNojsCommand(match, undefined, "en", t, 1, false);
    });

  test("a new one has no second panel around it, its title goes above", async () => {
    expect(await run("new")).toEqual({
      html: `<div class="command-result" data-ext="both"><b>new</b></div>`,
      meta: "<span>both</span>",
      totalPages: 1,
    });
  });

  test("an old one keeps the panel it has", async () => {
    const { html, meta } = await run("old");
    expect(html).toContain("nojs-command");
    expect(meta).toBeUndefined();
  });
});
