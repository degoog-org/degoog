import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdir, rm, writeFile } from "fs/promises";
import { join } from "path";
import { initServerKey } from "../../src/server/utils/security/server-key";
import { isolateRouteEnv } from "../helpers/route-modules";

type Router = { request: (url: string) => Response | Promise<Response> };

const REFRESH = /<noscript><meta http-equiv="refresh" content="0;url=([^"]*)"><\/noscript>/g;

let pages: Router;
let setNojs: (on: boolean) => Promise<void>;
let useTheme: (id: string | null) => Promise<unknown>;
let restoreEnv = (): void => {};
let dataDir = "";
const savedThemesDir = process.env.DEGOOG_THEMES_DIR;

const _page = async (path: string): Promise<string> =>
  (await pages.request(`http://localhost${path}`)).text();

const _targets = (html: string): string[] =>
  [...html.split("</head>")[0].matchAll(REFRESH)].map((match) => match[1]);

beforeAll(async () => {
  restoreEnv = isolateRouteEnv("degoog-nojs-redirect-");
  dataDir = process.env.DEGOOG_DATA_DIR ?? "";
  process.env.DEGOOG_BASE_URL = "https://example.org/degoog";
  process.env.DEGOOG_THEMES_DIR = join(dataDir, "themes");
  const theme = join(dataDir, "themes", "whole");
  await mkdir(theme, { recursive: true });
  await writeFile(
    join(theme, "theme.json"),
    JSON.stringify({ name: "whole", html: { index: "page.html", search: "page.html" } }),
  );
  await writeFile(
    join(theme, "page.html"),
    "<!doctype html><html><head></head><body data-own></body></html>",
  );
  const settings = await import("../../src/server/utils/settings/server-settings");
  setNojs = (on) => settings.setInstanceSettings({ nojsEnabled: String(on) });
  await initServerKey();
  const registry = await import("../../src/server/extensions/themes/registry");
  await registry.initThemes();
  useTheme = registry.setActiveTheme;
  pages = (await import("../../src/server/routes/pages/pages")).default;
});

afterAll(async () => {
  await useTheme(null);
  if (savedThemesDir === undefined) delete process.env.DEGOOG_THEMES_DIR;
  else process.env.DEGOOG_THEMES_DIR = savedThemesDir;
  restoreEnv();
  await rm(dataDir, { recursive: true, force: true });
});

describe("sending a visitor without JavaScript to the no-JS pages", () => {
  test("does nothing while no-JS is off", async () => {
    await setNojs(false);
    for (const path of ["/", "/search?q=cats"])
      expect(await _page(path)).not.toContain('http-equiv="refresh"');
  });

  test("points home at home and a search at the same search", async () => {
    await setNojs(true);
    expect(_targets(await _page("/"))).toEqual(["/degoog/nojs"]);
    expect(_targets(await _page("/search"))).toEqual(["/degoog/nojs"]);
    const [target] = _targets(
      await _page("/search?q=black+cats&type=images&page=3&time=week&lang=de"),
    );
    expect(target).toBe(
      "/degoog/nojs/search?q=black+cats&amp;type=tab%3Aengine%3Aimages&amp;page=3&amp;time=week&amp;lang=de",
    );
  });

  test("names a tab the way the no-JS pages do", async () => {
    await setNojs(true);
    const tab = async (type: string): Promise<string | null> =>
      new URL(
        _targets(await _page(`/search?q=cats&type=${type}`))[0].replaceAll("&amp;", "&"),
        "http://localhost",
      ).searchParams.get("type");
    expect(await tab("news")).toBe("tab:engine:news");
    expect(await tab("engine:news")).toBe("tab:engine:news");
    expect(await tab("tab:my-plugin")).toBe("tab:my-plugin");
    expect(await tab("web")).toBe("web");
  });

  test("keeps what the address carries inside the attribute", async () => {
    await setNojs(true);
    const [target] = _targets(
      await _page(`/search?q=${encodeURIComponent('"><script>alert(1)</script>')}`),
    );
    expect(target).toBe(
      "/degoog/nojs/search?q=%22%3E%3Cscript%3Ealert%281%29%3C%2Fscript%3E",
    );
  });

  test("reaches a theme with pages of its own, and leaves settings alone", async () => {
    await setNojs(true);
    await useTheme("whole");
    for (const path of ["/", "/search?q=cats"]) {
      const html = await _page(path);
      expect(html).toContain("data-own");
      expect(_targets(html)).toHaveLength(1);
    }
    expect(await _page("/settings")).not.toContain('http-equiv="refresh"');
    await useTheme(null);
  });
});
