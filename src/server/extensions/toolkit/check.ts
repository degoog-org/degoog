import { readdir } from "fs/promises";
import { join } from "path";
import type { BunPlugin } from "bun";
import { MODULES } from "./module";
import { TOOLKIT_NAME } from "./name";

const FROM_TOOLKIT = new RegExp(`^${TOOLKIT_NAME}(/|$)`);
const LOCALES = "locales";

const _names = (module: string): string =>
  Object.keys(MODULES[module] ?? {})
    .map((name) => `export const ${name} = 0;`)
    .join("\n");

const _onlyNames: BunPlugin = {
  name: TOOLKIT_NAME,
  setup(build) {
    build.onResolve({ filter: FROM_TOOLKIT }, ({ path }) => ({
      path,
      namespace: TOOLKIT_NAME,
    }));
    build.onLoad({ filter: /.*/, namespace: TOOLKIT_NAME }, ({ path }) => ({
      contents: _names(path),
      loader: "js",
    }));
  },
};

async function _checkCode(file: string): Promise<void> {
  const { success, logs } = await Bun.build({
    entrypoints: [file],
    target: "bun",
    packages: "external",
    plugins: [_onlyNames],
    throw: false,
  });
  if (!success)
    throw logs.length === 1
      ? logs[0]
      : new AggregateError(logs, `${logs.length} mistakes`);
}

async function _checkLocales(dir: string): Promise<void> {
  const names = await readdir(join(dir, LOCALES)).catch(() => []);
  for (const name of names.filter((file) => file.endsWith(".json"))) {
    const path = join(dir, LOCALES, name);
    await Bun.file(path)
      .json()
      .catch((err: unknown) => {
        throw new SyntaxError(`${path}: ${String(err)}`);
      });
  }
}

export async function checkSaved(file: string, dir: string): Promise<void> {
  await _checkCode(file);
  await _checkLocales(dir);
}
