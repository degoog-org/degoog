import { readdir, realpath, stat } from "fs/promises";
import { dirname, join, relative, resolve } from "path";
import type { BunPlugin } from "bun";
import { resolveContained } from "../../utils/paths";
import { DEPRECATED_DIR } from "../deprecated/files";
import { firstFile } from "../entry-files";
import { orLastWorking } from "../last-working";
import { toolkitScript, TOOLKIT_SCRIPT } from "./browser-toolkit";
import { PART_MODULE, TOOLKIT_NAME } from "./name";

const PAGE_FILE = "page.client.js";
const PACKAGES = "node_modules";
const CLIENT_SOURCE = /\.client\.[jt]sx?$/;
export const CLIENT_PART = /(?<!(?:^|[\\/])page)\.client\.[jt]sx$/;
const CLIENT_FILE = /\.client(\.[jt]sx?)?$/;
const SOURCES = [".jsx", ".tsx", ".js", ".ts"];
const A_PATH = /^[./]/;
const FROM_TOOLKIT = new RegExp(`^${TOOLKIT_NAME}(/|$)`);
const CORE_SOURCES = resolve(import.meta.dir, "../../..");
const START_PAGE = join(CORE_SOURCES, "client/toolkit/page.ts");
const ENTRY = "degoog-page";

interface PageSource {
  base: string;
  folder: string;
  namespace: string;
}

interface BuiltScript {
  stamp: string;
  code: Promise<string>;
}

interface Build {
  file: string;
  name: string;
  page?: PageSource;
}

const _built = new Map<string, BuiltScript>();

const _pageCode = (file: string, page: PageSource): string => `
import run from ${JSON.stringify(file)};
import { startPage } from ${JSON.stringify(START_PAGE)};
startPage(run, ${JSON.stringify(page)});
`;

const _toolkitAddress = async (name: string): Promise<string> => {
  const { version } = await toolkitScript();
  return `${"../".repeat(name.split("/").length)}${TOOLKIT_SCRIPT}?v=${version}`;
};

const _besides = (from: string, to: string): string => {
  const path = relative(dirname(from), to)
    .replace(/\\/g, "/")
    .replace(/(\.client)(\.[jt]sx?)$/, "$1.js");
  return path.startsWith(".") ? path : `./${path}`;
};

const _keepingPart = (path: string, text: string): string => `${text}
import * as degoogPart from ${JSON.stringify(path)};
import { keepPart as keepDegoogPart } from "${PART_MODULE}";
keepDegoogPart(degoogPart);`;

const _bundle = ({ file, page }: Build, toolkit: string): BunPlugin => ({
  name: ENTRY,
  setup(build) {
    build.onResolve({ filter: new RegExp(`^${ENTRY}$`) }, ({ path }) => ({
      path,
      namespace: ENTRY,
    }));
    build.onLoad({ filter: /.*/, namespace: ENTRY }, () => ({
      contents: page ? _pageCode(file, page) : "",
      loader: "js",
    }));
    build.onResolve({ filter: FROM_TOOLKIT }, () => ({
      path: toolkit,
      external: true,
    }));
    build.onResolve({ filter: A_PATH }, ({ path, importer, kind }) => {
      const isOwn =
        importer !== "" &&
        importer !== ENTRY &&
        !importer.startsWith(CORE_SOURCES);
      if (!isOwn) return undefined;
      if (!CLIENT_FILE.test(path)) {
        throw new Error(
          `${path} stays on the server. If the browser needs it too, call it .client, such as helpers.client.js`,
        );
      }
      if (kind === "dynamic-import") {
        return {
          path: _besides(file, Bun.resolveSync(path, dirname(importer))),
          external: true,
        };
      }
      return undefined;
    });
    build.onLoad({ filter: CLIENT_PART }, async ({ path }) => ({
      contents: _keepingPart(path, await Bun.file(path).text()),
      loader: path.endsWith(".tsx") ? "tsx" : "jsx",
    }));
  },
});

const _build = async (build: Build): Promise<string> => {
  const toolkit = await _toolkitAddress(build.name);
  const { outputs } = await Bun.build({
    entrypoints: [build.page ? ENTRY : build.file],
    root: dirname(build.file),
    target: "browser",
    format: "esm",
    env: "disable",
    minify: { whitespace: true },
    jsx: {
      runtime: "automatic",
      importSource: TOOLKIT_NAME,
      development: false,
    },
    plugins: [_bundle(build, toolkit)],
  });
  return outputs[0].text();
};

const _clientFilesIn = async (
  dir: string,
  skipped: string[],
  inside: string[],
): Promise<string[]> => {
  const real = await realpath(dir).catch(() => null);
  if (!real || inside.includes(real)) return [];
  const entries = await readdir(dir, { withFileTypes: true }).catch(() => []);
  const found = await Promise.all(
    entries.map(async (entry) => {
      if (entry.name.startsWith(".") || skipped.includes(entry.name)) return [];
      const path = join(dir, entry.name);
      const info = entry.isSymbolicLink()
        ? await stat(path).catch(() => null)
        : entry;
      if (info?.isDirectory())
        return _clientFilesIn(path, [PACKAGES], [...inside, real]);
      return info?.isFile() && CLIENT_SOURCE.test(entry.name) ? [path] : [];
    }),
  );
  return found.flat();
};

const _clientFiles = (dir: string): Promise<string[]> =>
  _clientFilesIn(
    resolve(dir),
    /** @deprecated old extension system */
    [PACKAGES, DEPRECATED_DIR],
    [],
  );

const _stampOf = async (dir: string): Promise<string> => {
  const files = await _clientFiles(dir);
  const stats = await Promise.all(
    files.sort().map(async (file) => ({ file, info: await stat(file) })),
  );
  return stats
    .map(({ file, info }) => `${file}:${info.ctimeMs}:${info.size}`)
    .join("\n");
};

export const hasClientFiles = async (dir: string): Promise<boolean> =>
  (await _clientFiles(dir)).length > 0;

const _sourceOf = async (dir: string, name: string): Promise<string | null> => {
  const path = resolveContained(dir, name);
  const stem = path?.replace(/\.js$/, "");
  return stem
    ? firstFile(
        "",
        SOURCES.map((ending) => `${stem}${ending}`),
      )
    : null;
};

const _script = async (
  dir: string,
  name: string,
  page?: PageSource,
): Promise<string> => {
  const file = await _sourceOf(dir, name);
  if (!file) return "";
  const stamp = [JSON.stringify(page), await _stampOf(dir)].join("\n");
  const known = _built.get(file);
  if (known?.stamp === stamp) return known.code;
  const code = orLastWorking(file, stamp, () => _build({ file, name, page }));
  _built.set(file, { stamp, code });
  return code;
};

export const clientFile = async (dir: string, name: string): Promise<string> =>
  CLIENT_FILE.test(name) && name !== PAGE_FILE ? _script(dir, name) : "";

export const pageScript = (dir: string, page: PageSource): Promise<string> =>
  _script(dir, PAGE_FILE, page);
