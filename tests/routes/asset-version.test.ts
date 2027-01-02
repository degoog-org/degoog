import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdir, rm, symlink, utimes, writeFile } from "fs/promises";
import { join } from "path";
import { getActiveTheme, initThemes, setActiveTheme } from "../../src/server/extensions/themes/registry";
import pluginAssetsRouter from "../../src/server/routes/extensions/plugin-assets";
import pagesRouter from "../../src/server/routes/pages/pages";
import {
  lockinNameSpace,
  prunePluginAssets,
  registerPluginScript,
} from "../../src/server/utils/extension-support/plugin-assets";
import {
  assetCacheControl,
  fillVersions,
  pluginScriptVersion,
} from "../../src/server/utils/net/asset-version";
import { pluginsDir, themesDir } from "../../src/server/utils/paths";
import { CSP_HEADER, SVG_CSP } from "../../src/server/utils/security/content-policy";

const KEPT = "private, max-age=31536000, immutable";
const THEME_ID = "asset-version-theme";
const PLUGIN_ID = "asset-version-plugin";
const THEME_DIR = join(themesDir(), THEME_ID);
const PLUGIN_DIR = join(pluginsDir(), PLUGIN_ID);
const THEME_SCRIPT = join(THEME_DIR, "theme.js");
const PLUGIN_SCRIPT = join(PLUGIN_DIR, "script.js");

const linkedVersion = async (): Promise<string> =>
  (await fillVersions("?v=__APP_VERSION__", await getActiveTheme())).slice("?v=".length);

const pluginScriptUrl = async (): Promise<string> =>
  `/plugins/${PLUGIN_ID}/script.js?v=${await pluginScriptVersion(PLUGIN_ID)}`;

const cacheControl = async (path: string): Promise<string | null> => {
  const res = await pluginAssetsRouter.request(`http://localhost${path}`);
  return res.headers.get("Cache-Control");
};

beforeAll(async () => {
  await mkdir(THEME_DIR, { recursive: true });
  await mkdir(PLUGIN_DIR, { recursive: true });
  await writeFile(join(THEME_DIR, "theme.json"), JSON.stringify({ name: "V" }));
  await writeFile(THEME_SCRIPT, "one();");
  await writeFile(PLUGIN_SCRIPT, "one();");
  await initThemes();
  await setActiveTheme(THEME_ID);
  registerPluginScript(PLUGIN_ID);
  lockinNameSpace(PLUGIN_ID, "slots/original");
});

afterAll(async () => {
  await setActiveTheme(null);
  await rm(THEME_DIR, { recursive: true, force: true });
  await rm(PLUGIN_DIR, { recursive: true, force: true });
  prunePluginAssets(pluginsDir());
  await initThemes();
});

describe("asset versions", () => {
  test("linked core and theme files are kept, other versions revalidate", async () => {
    const version = await linkedVersion();
    expect(await assetCacheControl("/public/app.js", version, await getActiveTheme())).toBe(KEPT);
    expect(await cacheControl(`/themes/${THEME_ID}/theme.js?v=${version}`)).toBe(KEPT);
    expect(await assetCacheControl("/public/app.js", "1.0.0", await getActiveTheme())).toBe("no-cache");
    expect(await cacheControl(`/themes/${THEME_ID}/theme.js`)).toBe("no-cache");
  });

  test("a theme that is not active always revalidates", async () => {
    const path = `/themes/${THEME_ID}/theme.js?v=${await linkedVersion()}`;
    await setActiveTheme(null);
    const coreOnly = `/themes/${THEME_ID}/theme.js?v=${await linkedVersion()}`;
    expect(await cacheControl(coreOnly)).toBe("no-cache");
    await setActiveTheme(THEME_ID);
    expect(await cacheControl(path)).toBe(KEPT);
  });

  test("editing a theme script changes the linked version", async () => {
    const before = await linkedVersion();
    await writeFile(THEME_SCRIPT, "two(); again();");
    expect(await linkedVersion()).not.toBe(before);
    expect(await cacheControl(`/themes/${THEME_ID}/theme.js?v=${before}`)).toBe("no-cache");
  });

  test("hidden scripts and edits that keep the size and date count too", async () => {
    const hidden = join(THEME_DIR, ".assets", "hidden.js");
    const date = new Date(0);
    const before = await linkedVersion();
    await mkdir(join(THEME_DIR, ".assets"));
    await writeFile(hidden, "one();");
    await utimes(hidden, date, date);
    const added = await linkedVersion();
    expect(added).not.toBe(before);
    await writeFile(hidden, "two();");
    await utimes(hidden, date, date);
    expect(await linkedVersion()).not.toBe(added);
  });

  test("editing a script behind a symlink changes the linked version", async () => {
    const target = join(THEME_DIR, "target.txt");
    await writeFile(target, "one();");
    await symlink(target, join(THEME_DIR, "linked.js"));
    const before = await linkedVersion();
    expect(await cacheControl(`/themes/${THEME_ID}/linked.js?v=${before}`)).toBe(KEPT);
    await writeFile(target, "two(); again();");
    expect(await linkedVersion()).not.toBe(before);
    expect(await cacheControl(`/themes/${THEME_ID}/linked.js?v=${before}`)).toBe("no-cache");
  });

  test("editing a plugin script stops the old version from being kept", async () => {
    const path = await pluginScriptUrl();
    expect(await cacheControl(path)).toBe(KEPT);
    await writeFile(PLUGIN_SCRIPT, "two(); again();");
    expect(await cacheControl(path)).toBe("no-cache");
  });

  test("an unchanged plugin file is not sent twice", async () => {
    const url = `http://localhost/plugins/${PLUGIN_ID}/script.js`;
    const first = await pluginAssetsRouter.request(url);
    const again = await pluginAssetsRouter.request(url, {
      headers: { "If-None-Match": first.headers.get("ETag") ?? "" },
    });
    expect(first.status).toBe(200);
    expect(again.status).toBe(304);
  });

  test("an unchanged plugin svg keeps its sandbox", async () => {
    await writeFile(join(PLUGIN_DIR, "logo.svg"), "<svg/>");
    const url = `http://localhost/plugins/${PLUGIN_ID}/logo.svg`;
    const first = await pluginAssetsRouter.request(url);
    const again = await pluginAssetsRouter.request(url, {
      headers: { "If-None-Match": first.headers.get("ETag") ?? "" },
    });
    expect(again.status).toBe(304);
    expect(again.headers.get(CSP_HEADER)).toBe(SVG_CSP);
  });

  test("a new plugin namespace stops the old version from being kept", async () => {
    const path = await pluginScriptUrl();
    lockinNameSpace(PLUGIN_ID, "slots/renamed");
    expect(await cacheControl(path)).toBe("no-cache");
    expect(await cacheControl(await pluginScriptUrl())).toBe(KEPT);
  });

  test("the visible version number stays the app version", async () => {
    expect(await fillVersions("degoog __APP_VERSION__", null)).toMatch(/^degoog \d+\.\d+/);
  });

  test("pages render without a plugin script that was removed", async () => {
    const link = `/plugins/${PLUGIN_ID}/script.js`;
    const page = async (): Promise<string> =>
      (await pagesRouter.request("http://localhost/")).text();
    expect(await page()).toContain(link);
    await rm(PLUGIN_SCRIPT);
    const html = await page();
    expect(html).toContain("</html>");
    expect(html).not.toContain(link);
  });

  test("files that cannot be read revalidate instead of failing the page", async () => {
    const kept = await linkedVersion();
    await rm(THEME_DIR, { recursive: true });
    expect(await linkedVersion()).toBe("");
    expect(await assetCacheControl("/public/app.js", kept, await getActiveTheme())).toBe("no-cache");
    expect(await assetCacheControl("/public/app.js", "", await getActiveTheme())).toBe("no-cache");
  });
});
