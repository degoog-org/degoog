import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import { bootCircuitFromPath } from "../../src/server/utils/extension-support/translation-circuit";

const ran = globalThis as { localeThatRan?: string };
const TEXT = { hello: "Hello" };
const _themesDir = process.env.DEGOOG_THEMES_DIR;
const _settingsFile = process.env.DEGOOG_PLUGIN_SETTINGS_FILE;

let root: string;

const _folder = async (name: string): Promise<string> => {
  const dir = join(root, name);
  await mkdir(join(dir, "locales"), { recursive: true });
  return dir;
};

const _linkToCode = async (dir: string, ending: string): Promise<void> => {
  const code = join(dir, `words.${ending}`);
  await writeFile(
    code,
    `globalThis.localeThatRan = "${ending}";\nexport default { hello: "from code" };\n`,
  );
  await symlink(code, join(dir, "locales", "en.json"));
};

const _wordsOf = async (name: string, content: string | Uint8Array) => {
  const dir = await _folder(name);
  await writeFile(join(dir, "locales", "en.json"), content);
  return (await bootCircuitFromPath(dir)).translations;
};

beforeAll(async () => {
  root = await mkdtemp(join(tmpdir(), "degoog-locales-"));
});

afterAll(async () => {
  delete ran.localeThatRan;
  if (_themesDir === undefined) delete process.env.DEGOOG_THEMES_DIR;
  else process.env.DEGOOG_THEMES_DIR = _themesDir;
  if (_settingsFile === undefined)
    delete process.env.DEGOOG_PLUGIN_SETTINGS_FILE;
  else process.env.DEGOOG_PLUGIN_SETTINGS_FILE = _settingsFile;
  await rm(root, { recursive: true, force: true });
});

describe("translation files", () => {
  test.each(["js", "mjs", "cjs", "ts", "tsx", "jsx"])(
    "a link to a .%s file never runs it",
    async (ending) => {
      delete ran.localeThatRan;
      const dir = await _folder(`code-${ending}`);
      await _linkToCode(dir, ending);

      expect((await bootCircuitFromPath(dir)).translations).toEqual({});
      expect(ran.localeThatRan).toBeUndefined();
    },
  );

  test("a theme with such a link still loads, without running it", async () => {
    delete ran.localeThatRan;
    process.env.DEGOOG_THEMES_DIR = join(root, "themes");
    process.env.DEGOOG_PLUGIN_SETTINGS_FILE = join(root, "settings.json");
    const dir = await _folder("themes/linked-theme");
    await writeFile(join(dir, "theme.json"), `{"name":"Linked"}`);
    await _linkToCode(dir, "js");
    const { getThemeById, initThemes } =
      await import("../../src/server/extensions/themes/registry");

    await initThemes();

    expect(getThemeById("linked-theme")?.manifest.name).toBe("Linked");
    expect(ran.localeThatRan).toBeUndefined();
  });

  test("a link to another translation file still works", async () => {
    const dir = await _folder("linked");
    await writeFile(join(dir, "words.json"), JSON.stringify(TEXT));
    await symlink(join(dir, "words.json"), join(dir, "locales", "en.json"));

    expect((await bootCircuitFromPath(dir)).translations).toEqual({ en: TEXT });
  });

  test("files saved by Windows editors still load", async () => {
    const json = JSON.stringify(TEXT);
    const utf16 = Buffer.from(`\uFEFF${json}`, "utf16le");

    expect(await _wordsOf("bom", `\uFEFF${json}`)).toEqual({ en: TEXT });
    expect(await _wordsOf("utf16", utf16)).toEqual({ en: TEXT });
  });

  test("a broken file is skipped and the others load", async () => {
    const dir = await _folder("broken");
    await writeFile(join(dir, "locales", "en.json"), JSON.stringify(TEXT));
    await writeFile(join(dir, "locales", "it.json"), `{"hello": `);

    expect((await bootCircuitFromPath(dir)).translations).toEqual({ en: TEXT });
  });

  test("a changed file is read again", async () => {
    expect(await _wordsOf("changed", `{"hello":"Old"}`)).toEqual({
      en: { hello: "Old" },
    });
    expect(await _wordsOf("changed", `{"hello":"New"}`)).toEqual({
      en: { hello: "New" },
    });
  });
});
