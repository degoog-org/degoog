import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdir, rm, writeFile } from "fs/promises";
import { join } from "path";
import { initThemes, setActiveTheme } from "../../src/server/extensions/themes/registry";
import pluginAssetsRouter from "../../src/server/routes/extensions/plugin-assets";
import {
  assetCacheControl,
  fillVersions,
  filesVersion,
} from "../../src/server/utils/net/asset-version";
import { pluginsDir, themesDir } from "../../src/server/utils/paths";

const KEPT = "private, max-age=31536000, immutable";
const THEME_ID = "asset-version-theme";
const PLUGIN_ID = "asset-version-plugin";
const THEME_DIR = join(themesDir(), THEME_ID);
const PLUGIN_DIR = join(pluginsDir(), PLUGIN_ID);
const THEME_SCRIPT = join(THEME_DIR, "theme.js");
const PLUGIN_SCRIPT = join(PLUGIN_DIR, "script.js");

const linkedVersion = async (): Promise<string> =>
  (await fillVersions("?v=__APP_VERSION__")).slice("?v=".length);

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
});

afterAll(async () => {
  await setActiveTheme(null);
  await rm(THEME_DIR, { recursive: true, force: true });
  await rm(PLUGIN_DIR, { recursive: true, force: true });
  await initThemes();
});

describe("asset versions", () => {
  test("linked core and theme files are kept, other versions revalidate", async () => {
    const version = await linkedVersion();
    expect(await assetCacheControl("/public/app.js", version)).toBe(KEPT);
    expect(await cacheControl(`/themes/${THEME_ID}/theme.js?v=${version}`)).toBe(KEPT);
    expect(await assetCacheControl("/public/app.js", "1.0.0")).toBe("no-cache");
    expect(await cacheControl(`/themes/${THEME_ID}/theme.js`)).toBe("no-cache");
  });

  test("editing a theme script changes the linked version", async () => {
    const before = await linkedVersion();
    await writeFile(THEME_SCRIPT, "two(); again();");
    expect(await linkedVersion()).not.toBe(before);
    expect(await cacheControl(`/themes/${THEME_ID}/theme.js?v=${before}`)).toBe("no-cache");
  });

  test("editing a plugin script stops the old version from being kept", async () => {
    const path = `/plugins/${PLUGIN_ID}/script.js?v=${await filesVersion([PLUGIN_SCRIPT])}`;
    expect(await cacheControl(path)).toBe(KEPT);
    await writeFile(PLUGIN_SCRIPT, "two(); again();");
    expect(await cacheControl(path)).toBe("no-cache");
  });

  test("the visible version number stays the app version", async () => {
    expect(await fillVersions("degoog __APP_VERSION__")).toMatch(/^degoog \d+\.\d+/);
  });
});
