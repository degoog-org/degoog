import { afterAll, beforeAll, expect, test } from "bun:test";
import { Hono } from "hono";
import { initPlugins } from "../../src/server/extensions/commands/registry";
import { onSide } from "../../src/server/extensions/deprecated/side";
import { initPluginRoutes } from "../../src/server/extensions/plugin-routes/registry";
import { initSlotPlugins } from "../../src/server/extensions/slots/registry";
import { placeHomeSlots } from "../../src/server/render/home-slots";
import { TOOLKIT_SCRIPT_PATH } from "../../src/server/render/toolkit-scripts";
import pluginRoutes from "../../src/server/routes/extensions/plugin-routes";
import { prunePluginAssets } from "../../src/server/utils/extension-support/plugin-assets";
import {
  clearPluginSettingsCache,
  setSettings,
} from "../../src/server/utils/settings/plugin-settings";
import {
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

const HOME = `<html><body><main id="main-home"></main></body></html>`;
const app = new Hono().route("/", pluginRoutes);

let folders: PluginFolders;

const home = (nojs = false): Promise<string> =>
  onSide("new", () => placeHomeSlots(HOME, { authenticated: false, nojs }));

const command = (name: string): string =>
  `{ name: "${name}", description: "d", trigger: "${name}", execute: async () => ({ title: "", html: "" }) }`;

beforeAll(async () => {
  folders = await openPluginFolders();
  clearPluginSettingsCache();
  await folders.write({
    "row/index.jsx": `import { extension, Grid } from "degoog";
      export default extension({ name: "row", slot: { position: "home", execute: () => <Grid scroll="desktop"><b>a</b></Grid> } });`,
    "fresh/index.jsx": `import { extension } from "degoog";
      export default extension({ name: "fresh", command: { trigger: "fresh", execute: () => null },
        routes: [{ method: "get", path: "/hi", handler: () => new Response("hi") }] });`,
    "aged/index.js": `export default ${command("aged")};
      export const routes = [{ method: "get", path: "/hi", handler: () => new Response("hi") }];`,
  });
  await initSlotPlugins();
  await initPlugins();
  await initPluginRoutes();
});

afterAll(async () => {
  await folders.close();
  prunePluginAssets(folders.dir);
});

test("a row on the home page brings the script for the mouse wheel, unless there are no scripts", async () => {
  expect(await home()).toContain(TOOLKIT_SCRIPT_PATH);
  expect(await home(true)).not.toContain("<script");
});

test("the routes of a new command stop when it's switched off, an old one's go on as they always did", async () => {
  for (const [folder, address, after] of [
    ["fresh", "~fresh", 403],
    ["aged", "aged", 200],
  ] as const) {
    const ask = async (): Promise<number> =>
      (await app.request(`/api/plugin/${address}/hi`)).status;
    expect(await ask()).toBe(200);
    await setSettings(`${folder}-command`, { disabled: "true" });
    expect(await ask()).toBe(after);
    await setSettings(`${folder}-command`, { disabled: "" });
    expect(await ask()).toBe(200);
  }
});
