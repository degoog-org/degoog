import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { Hono } from "hono";
import { onSide, type Side } from "../../src/server/extensions/deprecated/side";
import {
  getCommandInstanceById,
  initPlugins,
  matchBangCommand,
  reloadCommands,
} from "../../src/server/extensions/commands/registry";
import {
  getMiddleware,
  initMiddlewareRegistry,
} from "../../src/server/extensions/middleware/registry";
import pluginRoutes from "../../src/server/routes/extensions/plugin-routes";
import { toolkitRoutes } from "../../src/server/extensions/toolkit/route-address";
import {
  findPluginRoute,
  initPluginRoutes,
} from "../../src/server/extensions/plugin-routes/registry";
import { syncExtSettings } from "../../src/server/extensions/settings-sync";
import pluginAssets from "../../src/server/routes/extensions/plugin-assets";
import {
  getEnabledPluginCss,
  getPluginScriptFolders,
  getToolkitStyles,
} from "../../src/server/utils/extension-support/plugin-assets";
import { clearPluginSettingsCache } from "../../src/server/utils/settings/plugin-settings";
import {
  oldCommand,
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const app = new Hono().route("/", pluginAssets);

const status = async (path: string): Promise<number> =>
  (await app.request(path)).status;

const answer = (side: Side, bang: string): Promise<string | null> =>
  onSide(side, async () => {
    const match = matchBangCommand(bang);
    if (match?.type !== "command") return null;
    return (await match.command.execute("", { authenticated: false })).html;
  });

const OLD_CITY = `
let city = "";
export default {
  name: "city", description: "", trigger: "city",
  settingsSchema: [{ key: "city", label: "City", type: "text" }],
  configure(settings) { city = settings.city ?? ""; },
  execute: async () => ({ title: "", html: "old " + city }),
};
export const routes = [{ method: "get", path: "/both", handler: () => new Response("old") }];
export const middleware = { name: "old gate", handle: () => null };
`;

const newCommand = (trigger: string, text: string): string => `
import { extension } from "degoog";
export default extension({
  name: "${trigger}",
  settingsSchema: [{ key: "city", label: "City", type: "text" }],
  command: { trigger: "${trigger}", execute: (_args, { settings }) => <b>${text} {settings.city}</b> },
  routes: [
    { method: "get", path: "/both", handler: () => <i>new</i> },
    { method: "get", path: "/only-new", handler: () => <i>new</i> },
  ],
  settingsLogin: { url: () => "/login", check: () => false },
});
`;

let folders: PluginFolders;

beforeAll(async () => {
  folders = await openPluginFolders();
  clearPluginSettingsCache();
  await folders.write({
    "city/index.js": `export { default, routes, middleware } from "./deprecated/index.ts";\n`,
    "city/deprecated/index.ts": OLD_CITY,
    "city/style.css": ".old-city { color: red; }",
    "city/script.js": "window.cityIsOld = true;",
    "city/helper.js": "export const helper = 1;",
    "city/index.jsx": newCommand("city", "new"),
    "city/page.css": ".new-city { color: blue; }",
    "moved/deprecated/index.js": oldCommand("moved", "old"),
    "moved/deprecated/style.css": ".old-moved { color: red; }",
    "moved/deprecated/script.js": "window.movedIsOld = true;",
    "moved/deprecated/near.js": "window.nearIsOld = true;",
    "moved/index.jsx": newCommand("moved", "new"),
    "only-old/index.js": oldCommand("same", "first"),
    "only-old-too/index.js": oldCommand("same", "second"),
    "only-new/index.jsx": newCommand("only-new", "new"),
    "only-new/lib/server.js": "export const key = 1;",
    "only-new/map.client.js": "window.map = 1;",
    "a-broken/index.js": `throw new Error("boom");`,
    "half-broken/index.js": oldCommand("half", "old"),
    "half-broken/index.jsx": `import { extension } from "degoog";\nthrow new Error("boom");\nexport default extension({ name: "x" });`,
    "react-source/index.js": oldCommand("react", "built"),
    "react-source/index.jsx": `import React from "react";\nglobalThis.__ranReactSource = true;\n`,
  });
  await initMiddlewareRegistry();
  await initPlugins();
  await initPluginRoutes();
});

afterAll(() => folders.close());

describe("two versions of one plugin", () => {
  test("an old theme gets the old one, a new theme the new one, at the same time", async () => {
    const asked = Array.from(
      { length: 40 },
      (_, i) => (i % 2 ? "old" : "new") as Side,
    );
    const answers = await Promise.all(
      asked.map((side) => answer(side, "!city")),
    );
    expect(new Set(answers.filter((_, i) => asked[i] === "old"))).toEqual(
      new Set(["old "]),
    );
    expect(new Set(answers.filter((_, i) => asked[i] === "new"))).toEqual(
      new Set([
        `<div class="command-result" data-ext="city"><b>new </b></div>`,
      ]),
    );
  });

  test("a saved setting reaches both", async () => {
    const { setSettings } =
      await import("../../src/server/utils/settings/plugin-settings");
    await setSettings("city-command", { city: "Rome" });
    await syncExtSettings("city-command", { city: "Rome" });
    expect(await answer("old", "!city")).toBe("old Rome");
    expect(await answer("new", "!city")).toContain("new Rome");
  });

  test("each theme gets its own css and script", async () => {
    const oldCss = await onSide("old", getEnabledPluginCss);
    const newCss = (await onSide("new", getToolkitStyles))!.page;
    expect(oldCss).toContain(".old-city");
    expect(oldCss).not.toContain(".new-city");
    expect(newCss).toContain(".new-city");
    expect(newCss).not.toContain(".old-city");
    expect(onSide("old", getPluginScriptFolders)).toContain("city");
    expect(onSide("new", getPluginScriptFolders)).not.toContain("city");
  });

  test("a route answers from the old one first, and from the new one if only that has it", async () => {
    const ask = async (path: string): Promise<string> => {
      const route = findPluginRoute("city", "get", path);
      const response = await route!.handler(new Request("http://x/"), {
        authenticated: false,
      });
      return response.text();
    };
    expect(await ask("/both")).toBe("old");
    expect(await ask("/only-new")).toBe("<i>new</i>");
  });

  test("the address a new extension gives out reaches its own route", async () => {
    const ask = async (address: string): Promise<string> =>
      (await new Hono().route("/", pluginRoutes).request(address)).text();
    expect(await ask(`${toolkitRoutes("city")}/both`)).toBe("<i>new</i>");
    expect(await ask(`${toolkitRoutes("city")}/only-new`)).toBe("<i>new</i>");
    expect(await ask("/api/plugin/city/both")).toBe("old");
  });

  test("the login gate doesn't depend on the theme", () => {
    for (const side of ["old", "new"] as const) {
      expect(onSide(side, () => getMiddleware("city-middleware"))?.name).toBe(
        "city",
      );
    }
  });

  test("the new one only breaks itself", async () => {
    expect(await answer("new", "!half")).toBe("old");
    expect(await answer("old", "!half")).toBe("old");
  });
});

describe("old files inside deprecated/", () => {
  test("load the same, with the same id, css and script address", async () => {
    expect(await answer("old", "!moved")).toBe("old");
    expect(
      onSide("old", () => getCommandInstanceById("moved-command")),
    ).toBeDefined();
    expect(await onSide("old", getEnabledPluginCss)).toContain(".old-moved");
    expect(onSide("old", getPluginScriptFolders)).toContain("moved");
    expect(await status("/plugins/moved/script.js")).toBe(200);
    expect(await status("/plugins/moved/near.js")).toBe(200);
  });

  test("the old entry file can't be downloaded from there", async () => {
    expect(await status("/plugins/moved/index.js")).toBe(404);
    expect(await status("/plugins/moved/deprecated/index.js")).toBe(404);
  });
});

describe("plugins with one version", () => {
  test("show up in every theme", async () => {
    for (const side of ["old", "new"] as const) {
      expect(await answer(side, "!only-new")).toContain("new");
      expect(await answer(side, "!same")).toBe("first");
      expect(await answer(side, "!react")).toBe("built");
    }
  });

  test("the first folder keeps a trigger that two want, also after a reload", async () => {
    await reloadCommands(true);
    expect(await answer("new", "!same")).toBe("first");
  });

  test("an index.jsx that isn't for degoog is never run", () => {
    expect(
      (globalThis as Record<string, unknown>).__ranReactSource,
    ).toBeUndefined();
  });
});

describe("what a new plugin hands out", () => {
  test("only scripts that are named for the browser", async () => {
    expect(await status("/plugins/only-new/lib/server.js")).toBe(404);
    expect(await status("/plugins/only-new/map.client.js")).toBe(200);
    expect(await status("/plugins/only-new/index.jsx")).toBe(404);
  });

  test("scripts next to an old version stay as open as they were", async () => {
    expect(await status("/plugins/city/helper.js")).toBe(200);
  });
});
