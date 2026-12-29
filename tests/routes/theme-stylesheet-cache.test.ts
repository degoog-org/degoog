import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { mkdir, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

const ROOT = join(tmpdir(), `degoog-theme-css-${Date.now()}`);
const THEMES_ROOT = join(ROOT, "themes");
const SETTINGS_FILE = join(ROOT, "plugin-settings.json");
const THEME_ID = "cache-css-theme";

const _originalThemesDir = process.env.DEGOOG_THEMES_DIR;
const _originalSettingsFile = process.env.DEGOOG_PLUGIN_SETTINGS_FILE;

type Registry = typeof import("../../src/server/extensions/themes/registry");
type ThemeAssets = typeof import("../../src/server/render/theme-assets");

let registry: Registry;
let themeAssets: ThemeAssets;
let themesRouter: {
  request: (req: Request | string) => Response | Promise<Response>;
};

const writeThemeCss = async (css: string): Promise<void> => {
  await writeFile(join(THEMES_ROOT, THEME_ID, "style.css"), css);
  await registry.initThemes();
};

const linkHref = async (): Promise<string> =>
  (await themeAssets.themeCssLink(await registry.getActiveTheme())).match(/href="([^"]+)"/)?.[1] ?? "";

beforeAll(async () => {
  process.env.DEGOOG_THEMES_DIR = THEMES_ROOT;
  process.env.DEGOOG_PLUGIN_SETTINGS_FILE = SETTINGS_FILE;
  await mkdir(join(THEMES_ROOT, THEME_ID), { recursive: true });
  await writeFile(
    join(THEMES_ROOT, THEME_ID, "theme.json"),
    JSON.stringify({ name: "Cache CSS", css: "style.css" }),
  );
  registry = await import("../../src/server/extensions/themes/registry");
  themeAssets = await import("../../src/server/render/theme-assets");
  themesRouter = (await import("../../src/server/routes/extensions/themes"))
    .default;
  await writeThemeCss("body { color: red; }");
  await registry.setActiveTheme(THEME_ID);
});

afterAll(async () => {
  await rm(ROOT, { recursive: true, force: true });
  if (_originalThemesDir === undefined) delete process.env.DEGOOG_THEMES_DIR;
  else process.env.DEGOOG_THEMES_DIR = _originalThemesDir;
  if (_originalSettingsFile === undefined) delete process.env.DEGOOG_PLUGIN_SETTINGS_FILE;
  else process.env.DEGOOG_PLUGIN_SETTINGS_FILE = _originalSettingsFile;
});

describe("routes/themes stylesheet caching", () => {
  test("the linked theme stylesheet is kept by the browser", async () => {
    const href = await linkHref();
    const res = await themesRouter.request(`http://localhost${href}`);
    expect(res.status).toBe(200);
    expect(res.headers.get("Cache-Control")).toBe(
      "private, max-age=31536000, immutable",
    );
  });

  test("an outdated or missing version revalidates", async () => {
    for (const query of ["?v=000000000000", "?v=", ""]) {
      const res = await themesRouter.request(
        `http://localhost/theme/style.css${query}`,
      );
      expect(res.status).toBe(200);
      expect(res.headers.get("Cache-Control")).toBe("no-cache");
    }
  });

  test("changing the theme's css changes the link", async () => {
    const before = await linkHref();
    await writeThemeCss("body { color: blue; }");
    const after = await linkHref();
    expect(after).not.toBe(before);
    const res = await themesRouter.request(`http://localhost${after}`);
    expect(await res.text()).toContain("blue");
  });
});
