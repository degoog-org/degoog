import { stat } from "fs/promises";
import { join } from "path";
import { logger } from "../utils/logger";
import { TOOLKIT_NAME } from "./toolkit/name";

export const INDEX_FILES = ["index.js", "index.ts", "index.mjs", "index.cjs"];
const TOOLKIT_INDEX_FILES = ["index.jsx", "index.tsx"];

const _scanners = {
  jsx: new Bun.Transpiler({ loader: "jsx" }),
  tsx: new Bun.Transpiler({ loader: "tsx" }),
};

const _isFile = async (path: string): Promise<boolean> =>
  (await stat(path).catch(() => null))?.isFile() ?? false;

export const firstFile = async (dir: string, names: string[]): Promise<string | null> => {
  for (const name of names) {
    const path = join(dir, name);
    if (await _isFile(path)) return path;
  }
  return null;
};

const _importsToolkit = async (path: string): Promise<boolean> => {
  const scanner = path.endsWith(".tsx") ? _scanners.tsx : _scanners.jsx;
  try {
    const imports = scanner.scanImports(await Bun.file(path).text());
    return imports.some((found) => found.path === TOOLKIT_NAME);
  } catch (err) {
    logger.warn("extensions", `Could not read ${path}`, err);
    return false;
  }
};

export const toolkitEntry = async (dir: string): Promise<string | null> => {
  const path = await firstFile(dir, TOOLKIT_INDEX_FILES);
  return path && (await _importsToolkit(path)) ? path : null;
};
