import { afterAll, beforeAll, describe, expect, spyOn, test } from "bun:test";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { dirname, join } from "path";
import { logger } from "../../src/server/utils/logger";

const SECRET = "outside-the-theme";
const ID = "my-theme";
const ENV = {
  DEGOOG_THEMES_DIR: process.env.DEGOOG_THEMES_DIR,
  DEGOOG_PLUGIN_SETTINGS_FILE: process.env.DEGOOG_PLUGIN_SETTINGS_FILE,
};

type Registry = typeof import("../../src/server/extensions/themes/registry");
type Theme = NonNullable<ReturnType<Registry["getThemeById"]>>;

let root: string;
let themes: string;
let registry: Registry;
let theme: Theme;
let loadNojsTemplate: typeof import("../../src/server/nojs/templates").loadNojsTemplate;
let router: typeof import("../../src/server/routes/extensions/plugin-assets").default;

const _write = async (path: string, text: string): Promise<void> => {
  await mkdir(dirname(path), { recursive: true });
  await writeFile(path, text);
};

const _link = async (target: string, path: string): Promise<void> => {
  await mkdir(dirname(path), { recursive: true });
  await symlink(target, path);
};

const _load = async (
  manifest: Record<string, unknown>,
  fill?: (dir: string) => Promise<void>,
): Promise<void> => {
  const dir = join(themes, ID);
  await rm(dir, { recursive: true, force: true });
  await _write(
    join(dir, "theme.json"),
    JSON.stringify({ name: ID, ...manifest }),
  );
  await fill?.(dir);
  await registry.initThemes();
  await registry.setActiveTheme(ID);
  theme = registry.getThemeById(ID) as Theme;
};

const _html = (page: "404" | "index") => registry.getThemeHtml(theme, page);
const _templates = () => registry.getThemeTemplatesHtml(theme);
const _nojs = (name: string) => loadNojsTemplate(name, theme);

const _served = async (path: string): Promise<Response> =>
  router.request(`http://localhost/themes/${path}`);

const _everything = async (): Promise<string> =>
  [
    theme.compiledCss,
    await _html("404"),
    await _templates(),
    await _nojs("result"),
    JSON.stringify(theme.t?.translations),
  ].join("\n");

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "degoog-theme-files-"));
  themes = join(root, "themes");
  process.env.DEGOOG_THEMES_DIR = themes;
  process.env.DEGOOG_PLUGIN_SETTINGS_FILE = join(root, "settings.json");
  await _write(join(root, "secret.json"), JSON.stringify({ key: SECRET }));
  await _write(
    join(themes, `${ID}-2`, "secret.json"),
    JSON.stringify({ key: SECRET }),
  );
  registry = await import("../../src/server/extensions/themes/registry");
  ({ loadNojsTemplate } = await import("../../src/server/nojs/templates"));
  ({ default: router } =
    await import("../../src/server/routes/extensions/plugin-assets"));
});

afterAll(async () => {
  for (const [name, value] of Object.entries(ENV)) {
    if (value === undefined) delete process.env[name];
    else process.env[name] = value;
  }
  await rm(root, { recursive: true, force: true });
});

describe("theme files", () => {
  test.each([
    ["the data folder", "../../secret.json"],
    ["a theme whose name starts the same", `../${ID}-2/secret.json`],
    ["a detour through its own folder", "images/../../../secret.json"],
  ])("theme.json can't name a file in %s", async (_, file) => {
    await _load({
      css: file,
      html: { "404": file, index: file },
      templates: { "degoog-result": file, result: file },
    });

    expect(theme.compiledCss).toBeUndefined();
    expect(await _html("404")).toBeNull();
    expect(await _templates()).toBe("");
    expect(await _everything()).not.toContain(SECRET);
  });

  test("an absolute path counts from the theme's folder", async () => {
    await _load(
      { css: join(root, "secret.json"), html: { "404": "/404.html" } },
      (dir) => _write(join(dir, "404.html"), "<p>mine</p>"),
    );

    expect(theme.compiledCss).toBeUndefined();
    expect(await _html("404")).toBe("<p>mine</p>");
  });

  test("a link to a file outside shows nothing", async () => {
    await _load(
      {
        css: "style.css",
        html: { "404": "404.html" },
        templates: { "degoog-card": "card.html" },
      },
      async (dir) => {
        for (const file of [
          "style.css",
          "404.html",
          "card.html",
          "nojs/result.html",
          "locales/en.json",
          "images/a.json",
        ])
          await _link(join(root, "secret.json"), join(dir, file));
        await _link(root, join(dir, "linked"));
      },
    );

    expect(await _everything()).not.toContain(SECRET);
    expect(theme.t?.translations).toEqual({});
    expect((await _served(`${ID}/images/a.json`)).status).toBe(404);
    expect((await _served(`${ID}/linked/secret.json`)).status).toBe(404);
  });

  test("a theme.json outside the folder is no theme", async () => {
    await _load({});
    await _write(join(root, "theme.json"), `{"name":"${SECRET}"}`);
    await _link(
      join(root, "theme.json"),
      join(themes, "borrowed", "theme.json"),
    );

    await registry.initThemes();

    expect(registry.getThemes().map((each) => each.id)).toEqual([ID]);
  });

  test("files and links inside the folder work as before", async () => {
    await _load(
      {
        css: "./css/../css/style.css",
        html: { "404": "pages/404.html" },
        templates: { "degoog-card": "card.html" },
      },
      async (dir) => {
        await _write(join(dir, "real", "style.css"), "a{color:red}");
        await _link(join(dir, "real"), join(dir, "css"));
        await _write(join(dir, "pages", "404.html"), "<p>gone</p>");
        await _write(join(dir, "card.html"), "<p>card</p>");
        await _write(join(dir, "nojs", "result.html"), "<p>plain</p>");
        await _write(join(dir, "words.json"), `{"hello":"Hello"}`);
        await _link("../words.json", join(dir, "locales", "en.json"));
        await _write(join(dir, "..hidden.css"), "b{}");
      },
    );

    expect(theme.compiledCss).toBe("a{color:red}");
    expect(await _html("404")).toBe("<p>gone</p>");
    expect(await _templates()).toContain("<p>card</p>");
    expect(await _nojs("result")).toContain("plain");
    expect(theme.t?.translations).toEqual({ en: { hello: "Hello" } });
    expect(await (await _served(`${ID}/css/style.css`)).text()).toBe(
      "a{color:red}",
    );
  });

  test("a theme folder that is a link itself still serves its files", async () => {
    await _write(join(root, "work", "style.css"), "a{color:blue}");
    await _link(join(root, "secret.json"), join(root, "work", "secret.json"));
    await _link(join(root, "work"), join(themes, "linked-theme"));

    const css = await _served("linked-theme/style.css");

    expect(await css.text()).toBe("a{color:blue}");
    expect((await _served("linked-theme/secret.json")).status).toBe(404);
  });

  test("the log names the theme and the file once, without its content", async () => {
    const warn = spyOn(logger, "warn").mockImplementation(() => {});
    try {
      const file = "../../secret.json?once";
      await _load({ css: file, html: { "404": file } });
      await _html("404");
      await registry.initThemes();

      const lines = warn.mock.calls
        .map((call) => call.join(" "))
        .filter((line) => line.includes(file));
      expect(lines).toHaveLength(1);
      expect(lines[0]).toContain(ID);
      expect(lines[0]).not.toContain(SECRET);
    } finally {
      warn.mockRestore();
    }
  });
});
