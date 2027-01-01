import { stat } from "fs/promises";
import { dirname, join, resolve } from "path";
import { Glob, type BunPlugin } from "bun";
import { logger } from "../../utils/logger";
import { firstFile } from "../entry-files";

const PAGE_FILES = ["page.client.jsx", "page.client.tsx", "page.client.js", "page.client.ts"];
const CLIENT_FILES = new Glob("**/*.client.{js,jsx,ts,tsx}");
const CLIENT_FILE = /\.client(\.[jt]sx?)?$/;
const A_PATH = /^[./]/;
const CORE_SOURCES = resolve(import.meta.dir, "../../..");
const START_PAGE = join(CORE_SOURCES, "client/toolkit/page.ts");
const ENTRY = "degoog-page";

interface PageSource {
  folder: string;
  dir: string;
  routes: string;
  namespace: string;
}

interface BuiltScript {
  stamp: string;
  code: Promise<string>;
}

const _built = new Map<string, BuiltScript>();

const _entryCode = (file: string, { routes, namespace }: PageSource): string => `
import run from ${JSON.stringify(file)};
import { startPage } from ${JSON.stringify(START_PAGE)};
startPage(run, ${JSON.stringify({ routes, namespace })});
`;

const _bundle = (file: string, source: PageSource): BunPlugin => ({
  name: ENTRY,
  setup(build) {
    build.onResolve({ filter: new RegExp(`^${ENTRY}$`) }, ({ path }) => ({ path, namespace: ENTRY }));
    build.onLoad({ filter: /.*/, namespace: ENTRY }, () => ({
      contents: _entryCode(file, source),
      loader: "js",
    }));
    build.onResolve({ filter: A_PATH }, ({ path, importer }) => {
      const isOwn = importer !== ENTRY && !importer.startsWith(CORE_SOURCES);
      if (isOwn && !CLIENT_FILE.test(path)) {
        throw new Error(`${path} stays on the server. If the browser needs it too, call it .client, such as helpers.client.js`);
      }
      return undefined;
    });
  },
});

const _build = async (file: string, source: PageSource): Promise<string> => {
  try {
    const { outputs } = await Bun.build({
      entrypoints: [ENTRY],
      root: dirname(file),
      target: "browser",
      format: "esm",
      env: "disable",
      minify: { whitespace: true },
      plugins: [_bundle(file, source)],
    });
    return await outputs[0].text();
  } catch (err) {
    logger.warn("extensions", `${file} is left out`, err);
    return "";
  }
};

const _stampOf = async (dir: string): Promise<string> => {
  const files = await Array.fromAsync(CLIENT_FILES.scan({ cwd: dir, absolute: true, followSymlinks: true }));
  const stats = await Promise.all(files.sort().map(async (file) => ({ file, info: await stat(file) })));
  return stats.map(({ file, info }) => `${file}:${info.ctimeMs}:${info.size}`).join("\n");
};

export const pageScript = async (source: PageSource): Promise<string> => {
  const file = await firstFile(source.dir, PAGE_FILES);
  if (!file) return "";
  const stamp = [source.routes, source.namespace, await _stampOf(source.dir)].join("\n");
  const known = _built.get(file);
  if (known?.stamp === stamp) return known.code;
  const code = _build(file, source);
  _built.set(file, { stamp, code });
  return code;
};
