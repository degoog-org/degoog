import { describe, expect, test } from "bun:test";
import { readFileSync } from "node:fs";

const FOLDER = "src/server/extensions/deprecated/";
const MARK = "/** @deprecated old extension system */";

const USED_BY = [
  "src/server/extensions/commands/registry.ts",
  "src/server/extensions/folder-loader.ts",
  "src/server/extensions/interceptors/registry.ts",
  "src/server/extensions/known-secrets.ts",
  "src/server/extensions/middleware/registry.ts",
  "src/server/extensions/plugin-routes/registry.ts",
  "src/server/extensions/registry-factory.ts",
  "src/server/extensions/search-bar/registry.ts",
  "src/server/extensions/search-result-tabs/registry.ts",
  "src/server/extensions/settings-sync.ts",
  "src/server/extensions/slots/registry.ts",
  "src/server/extensions/toolkit/client-script.ts",
  "src/server/extensions/toolkit/server-script.ts",
  "src/server/index.ts",
  "src/server/routes/extensions/plugin-assets.ts",
  "src/server/routes/settings/settings-auth.ts",
  "src/server/utils/extension-support/plugin-assets.ts",
  "src/server/utils/settings/plugin-settings.ts",
];

const files = [...new Bun.Glob("src/**/*.{ts,tsx}").scanSync(".")].sort();

const importsFolder = (path: string): boolean =>
  /from "[^"]*\/deprecated\/[^"]+"/.test(readFileSync(path, "utf8"));

describe("the old extension system stays in one folder", () => {
  test("only these files may use it. To take it out, delete the folder and work through this list", () => {
    expect(
      files.filter((path) => !path.startsWith(FOLDER) && importsFolder(path)),
    ).toEqual(USED_BY);
  });

  test("each of them marks the lines", () => {
    expect(
      USED_BY.filter((path) => !readFileSync(path, "utf8").includes(MARK)),
    ).toEqual([]);
  });

  test("everything the folder exports is marked", () => {
    const unmarked = files
      .filter((path) => path.startsWith(FOLDER))
      .flatMap((path) => {
        const lines = readFileSync(path, "utf8").split("\n");
        return lines.filter(
          (line, i) => line.startsWith("export ") && lines[i - 1] !== MARK,
        );
      });
    expect(unmarked).toEqual([]);
  });
});
