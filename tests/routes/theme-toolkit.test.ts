import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdir, rm, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

const ROOT = join(tmpdir(), `degoog-theme-toolkit-${Date.now()}`);
const THEMES_ROOT = join(ROOT, "themes");
const _themesDir = process.env.DEGOOG_THEMES_DIR;
const _settingsFile = process.env.DEGOOG_PLUGIN_SETTINGS_FILE;
const _serverFile = process.env.DEGOOG_SERVER_SETTINGS_FILE;

type Registry = typeof import("../../src/server/extensions/themes/registry");
type Render = typeof import("../../src/server/routes/pages/render");

let registry: Registry;
let render: Render;

const _addTheme = async (id: string, manifest: Record<string, unknown>): Promise<void> => {
  await mkdir(join(THEMES_ROOT, id), { recursive: true });
  await writeFile(join(THEMES_ROOT, id, "theme.json"), JSON.stringify({ name: id, ...manifest }));
};

const _page = async (theme: string): Promise<string> => {
  await registry.setActiveTheme(theme);
  return render.buildThemedLayoutPage("<div></div>", {
    locale: "en",
    theme: await registry.getActiveTheme(),
  });
};

beforeAll(async () => {
  process.env.DEGOOG_THEMES_DIR = THEMES_ROOT;
  process.env.DEGOOG_PLUGIN_SETTINGS_FILE = join(ROOT, "plugin-settings.json");
  process.env.DEGOOG_SERVER_SETTINGS_FILE = join(ROOT, "server-settings.json");
  await _addTheme("plain", {});
  await _addTheme("full", {
    layerCoreCss: true,
    regions: { filters: { desktop: ".column" } },
    settingsSchema: [{ key: "radius", label: "Radius", type: "range", default: "6" }],
    cssVarsFromSettings: { radius: { name: "--r", unit: "px" } },
  });
  registry = await import("../../src/server/extensions/themes/registry");
  render = await import("../../src/server/routes/pages/render");
  await registry.initThemes();
});

afterAll(async () => {
  await registry.setActiveTheme(null);
  await rm(ROOT, { recursive: true, force: true });
  if (_themesDir === undefined) delete process.env.DEGOOG_THEMES_DIR;
  else process.env.DEGOOG_THEMES_DIR = _themesDir;
  if (_settingsFile === undefined) delete process.env.DEGOOG_PLUGIN_SETTINGS_FILE;
  else process.env.DEGOOG_PLUGIN_SETTINGS_FILE = _settingsFile;
  if (_serverFile === undefined) delete process.env.DEGOOG_SERVER_SETTINGS_FILE;
  else process.env.DEGOOG_SERVER_SETTINGS_FILE = _serverFile;
});

describe("theme toolkit on the page", () => {
  test("a theme that asks for nothing gets the page as it always was", async () => {
    const html = await _page("plain");
    expect(html).toContain("/public/themes/degoog-theme/style.css?");
    expect(html).not.toContain("style.layered.css");
    expect(html).not.toContain("degoog-theme-vars");
    expect(html).not.toContain("__DEGOOG_REGIONS__");
    expect(html).not.toContain("data-home-cards");
  });

  test("a theme can have layered core styles, its settings as CSS and its own places", async () => {
    const html = await _page("full");
    expect(html).toContain("/public/themes/degoog-theme/style.layered.css?");
    expect(html).not.toContain("degoog-theme/style.css?");
    expect(html).toContain('<style id="degoog-theme-vars">:root{--r:6px}</style>');
    expect(html).toContain('"filters":{"desktop":{"into":".column"}}');
  });
});
