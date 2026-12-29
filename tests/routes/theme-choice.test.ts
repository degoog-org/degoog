import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { mkdir, rm, symlink, writeFile } from "fs/promises";
import { join } from "path";
import { BUILT_IN_THEME, THEME_COOKIE, type ThemesResponse } from "../../src/shared/settings/theme-choice";
import { isolateRouteEnv } from "../helpers/route-modules";

type Registry = typeof import("../../src/server/extensions/themes/registry");
type NojsTemplates = typeof import("../../src/server/nojs/templates");
type Router = { request: (url: string, init?: RequestInit) => Response | Promise<Response> };

const REPO_URL = "https://example.com/themes.git";
const REPO_DIR = "example-themes";

let registry: Registry;
let nojs: NojsTemplates;
let pages: Router;
let themes: Router;
let restoreEnv = (): void => {};
let dataDir = "";

const _originalThemesDir = process.env.DEGOOG_THEMES_DIR;

const _addTheme = async (id: string, manifest: Record<string, unknown> = {}): Promise<void> => {
  const dir = join(dataDir, "themes", id);
  await mkdir(join(dir, "nojs"), { recursive: true });
  await writeFile(join(dir, "theme.json"), JSON.stringify({ name: id, css: "style.css", ...manifest }));
  await writeFile(join(dir, "style.css"), `.${id} { color: red; }`);
  await writeFile(join(dir, "nojs", "logo.html"), `<b>${id}</b>`);
};

const _page = async (choice?: string): Promise<string> => {
  const headers = choice === undefined ? undefined : { Cookie: `${THEME_COOKIE}=${encodeURIComponent(choice)}` };
  return (await pages.request("http://localhost/", { headers })).text();
};

const _themeLinks = (html: string): string[] =>
  [...html.matchAll(/\/theme\/style\.css\?[^"]*theme=([^"&]+)/g)].map((match) => match[1]);

beforeAll(async () => {
  restoreEnv = isolateRouteEnv("degoog-theme-choice-");
  dataDir = process.env.DEGOOG_DATA_DIR ?? "";
  process.env.DEGOOG_THEMES_DIR = join(dataDir, "themes");
  await _addTheme("alpha");
  await _addTheme("beta", { html: { layout: "layout.html" } });
  await writeFile(
    join(dataDir, "themes", "beta", "layout.html"),
    "<html><head>__THEME_CSS__</head><body data-layout=\"beta\">__PAGE_CONTENT__</body></html>",
  );
  await _addTheme("sneaky");
  await _addTheme("disguised");
  const shots = (name: string): string => join(dataDir, "store", REPO_DIR, name, "screenshots");
  await mkdir(shots("alpha"), { recursive: true });
  await writeFile(join(shots("alpha"), "1.webp"), "first");
  await writeFile(join(shots("alpha"), "2.webp"), "second");
  await mkdir(shots("sneaky"), { recursive: true });
  await writeFile(join(dataDir, "secrets.json"), "secret");
  await symlink(join(dataDir, "secrets.json"), join(shots("sneaky"), "1.png"));
  await mkdir(shots("disguised"), { recursive: true });
  await writeFile(join(dataDir, "store", REPO_DIR, "page.html"), "<script>1</script>");
  await symlink(join(dataDir, "store", REPO_DIR, "page.html"), join(shots("disguised"), "1.png"));
  const installed = ["alpha", "sneaky", "disguised"].map((name) => ({
    repoUrl: REPO_URL, type: "theme", itemPath: name, installedAs: name, installedAt: "", version: "1.0.0",
  }));
  await writeFile(
    join(dataDir, "repos.json"),
    JSON.stringify({ repos: [{ url: REPO_URL, localPath: REPO_DIR, name: "themes" }], installed }),
  );
  registry = await import("../../src/server/extensions/themes/registry");
  nojs = await import("../../src/server/nojs/templates");
  pages = (await import("../../src/server/routes/pages/pages")).default;
  themes = (await import("../../src/server/routes/extensions/themes")).default;
  await registry.initThemes();
});

beforeEach(async () => {
  await registry.setActiveTheme("alpha");
});

afterAll(async () => {
  await registry.setActiveTheme(null);
  if (_originalThemesDir === undefined) delete process.env.DEGOOG_THEMES_DIR;
  else process.env.DEGOOG_THEMES_DIR = _originalThemesDir;
  restoreEnv();
  await registry.initThemes();
  await rm(dataDir, { recursive: true, force: true });
});

describe("a visitor's own theme", () => {
  test("replaces the instance default, layout included, and is the only theme on the page", async () => {
    const html = await _page("beta");
    expect(_themeLinks(html)).toEqual(["beta"]);
    expect(html).toContain('data-layout="beta"');
  });

  test("leaves everybody else on the instance default", async () => {
    await _page("beta");
    expect(_themeLinks(await _page())).toEqual(["alpha"]);
  });

  test("falls back to the instance default once the theme is gone", async () => {
    expect(_themeLinks(await _page("uninstalled"))).toEqual(["alpha"]);
    expect(_themeLinks(await _page("../alpha"))).toEqual(["alpha"]);
  });

  test("can be the built-in one while the instance uses another", async () => {
    expect(_themeLinks(await _page(BUILT_IN_THEME))).toEqual([]);
  });

  test("gets the stylesheet its link asks for", async () => {
    const res = await themes.request("http://localhost/theme/style.css?theme=beta");
    expect(await res.text()).toContain(".beta");
  });

  test("keeps nojs templates apart", async () => {
    const [alpha, beta] = [registry.getThemeById("alpha"), registry.getThemeById("beta")];
    expect(await nojs.loadNojsTemplate("logo", alpha)).toContain("alpha");
    expect(await nojs.loadNojsTemplate("logo", beta)).toContain("beta");
    expect(await nojs.loadNojsTemplate("logo", alpha)).toContain("alpha");
  });

  test("a request that outlives a theme reload doesn't leave its old nojs template behind", async () => {
    const page = (name: string): string => join(dataDir, "themes", "gamma", name);
    await _addTheme("gamma", { templates: { result: "old.html" } });
    await rm(page("nojs"), { recursive: true });
    await writeFile(page("old.html"), "<b>old</b>");
    await writeFile(page("new.html"), "<b>new</b>");
    await registry.initThemes();
    const before = registry.getThemeById("gamma");
    await _addTheme("gamma", { templates: { result: "new.html" } });
    await registry.initThemes();
    const after = registry.getThemeById("gamma");
    await rm(join(dataDir, "themes", "gamma", "nojs"), { recursive: true, force: true });
    await nojs.loadNojsTemplate("result", before);
    const served = await nojs.loadNojsTemplate("result", after);
    await rm(join(dataDir, "themes", "gamma"), { recursive: true });
    await registry.initThemes();
    expect(served).toContain("new");
  });
});

describe("theme thumbnails", () => {
  test("come from the store copy on disk, and only when there is one", async () => {
    const body = (await (await themes.request("http://localhost/api/themes")).json()) as ThemesResponse;
    const thumbnails = Object.fromEntries(body.themes.map(({ id, thumbnail }) => [id, thumbnail]));
    expect(thumbnails).toEqual({ alpha: "/api/themes/alpha/thumbnail", beta: null, sneaky: null, disguised: null });
    const res = await themes.request(`http://localhost${thumbnails.alpha}`);
    expect(res.headers.get("Content-Type")).toBe("image/webp");
    expect(await res.text()).toBe("first");
  });

  test("never follow a link out of the repo", async () => {
    expect((await themes.request("http://localhost/api/themes/sneaky/thumbnail")).status).toBe(404);
  });

  test("never serve a page that a repo links to under an image name", async () => {
    expect((await themes.request("http://localhost/api/themes/disguised/thumbnail")).status).toBe(404);
  });
});
