import { describe, test, expect, beforeAll, afterAll } from "bun:test";
import { mkdir, writeFile, rm } from "fs/promises";
import { join } from "path";
import { pluginsDir, themesDir } from "../../src/server/utils/paths";

const FOLDER = "entry-any-case";
const PLUGIN_FILES = ["Index.js", "script.js", "indexer.js", "lib/index.js"];
const THEME_FILES = ["Index.js", "Theme.json"];

let pluginDir: string;
let themeDir: string;
let pluginAssetsRouter: {
  request: (req: Request | string) => Response | Promise<Response>;
};

beforeAll(async () => {
  pluginDir = join(pluginsDir(), FOLDER);
  themeDir = join(themesDir(), FOLDER);
  await mkdir(join(pluginDir, "lib"), { recursive: true });
  await mkdir(themeDir, { recursive: true });
  for (const file of PLUGIN_FILES) await writeFile(join(pluginDir, file), "{}");
  for (const file of THEME_FILES) await writeFile(join(themeDir, file), "{}");

  const mod = await import("../../src/server/routes/extensions/plugin-assets");
  pluginAssetsRouter = mod.default;
});

afterAll(async () => {
  await rm(pluginDir, { recursive: true, force: true });
  await rm(themeDir, { recursive: true, force: true });
});

const status = async (path: string): Promise<number> =>
  (await pluginAssetsRouter.request(`http://localhost/${path}`)).status;

describe("routes/plugin-assets entry files", () => {
  test.each([
    `plugins/${FOLDER}/Index.js`,
    `themes/${FOLDER}/Index.js`,
    `themes/${FOLDER}/Theme.json`,
  ])("%s is refused whatever its case", async (path) => {
    expect(await status(path)).toBe(404);
  });

  test.each(["script.js", "indexer.js", "lib/index.js"])(
    "%s is still served",
    async (file) => {
      expect(await status(`plugins/${FOLDER}/${file}`)).toBe(200);
    },
  );
});
