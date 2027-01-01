import { afterAll, beforeAll, expect, spyOn, test } from "bun:test";
import { symlink } from "fs/promises";
import { join } from "path";
import {
  hasClientFiles,
  pageScript,
} from "../../src/server/extensions/toolkit/client-script";
import {
  openPluginFolders,
  type PluginFolders,
} from "../helpers/plugin-folders";

let folders: PluginFolders;

const dirOf = (name: string): string => join(folders.dir, name);

beforeAll(async () => {
  folders = await openPluginFolders();
  await folders.write({
    "packages/node_modules/lib/a.client.js": "",
    "packages/src/node_modules/lib/b.client.js": "",
    "old/deprecated/a.client.js": "",
    "nested/parts/deprecated/a.client.jsx": "",
    "plain/index.jsx": "",
    "linked/index.jsx": "",
    "linked-elsewhere/a.client.ts": "",
    "circle/index.jsx": "",
    "page/page.client.js": `export default () => {};`,
    "page/node_modules/lib/a.client.js": "1",
    "page/deprecated/a.client.js": "1",
  });
  await symlink(dirOf("linked-elsewhere"), join(dirOf("linked"), "parts"));
  await symlink(dirOf("circle"), join(dirOf("circle"), "again"));
});

afterAll(() => folders.close());

test.each([
  ["packages", false],
  ["old", false],
  ["nested", true],
  ["plain", false],
  ["linked", true],
  ["circle", false],
  ["missing", false],
])("%s has files for the browser: %p", async (name, has) => {
  expect(await hasClientFiles(dirOf(name))).toBe(has);
});

test("a page script is built again for the plugin's own files, not for packages or the old version", async () => {
  const build = spyOn(Bun, "build");
  const open = (): Promise<string> =>
    pageScript(dirOf("page"), { base: "page", folder: "page", namespace: "p" });
  await open();
  const first = build.mock.calls.length;
  expect(first).toBeGreaterThan(0);

  await folders.write({
    "page/node_modules/lib/a.client.js": "changed",
    "page/deprecated/a.client.js": "changed",
  });
  await open();
  expect(build.mock.calls.length).toBe(first);

  await folders.write({ "page/lib/words.client.js": "export const a = 1;" });
  await open();
  expect(build.mock.calls.length).toBe(first + 1);
  build.mockRestore();
});
