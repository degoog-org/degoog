import { existsSync } from "fs";
import { join } from "path";
import { INDEX_FILES, firstFile } from "../entry-files";

/** @deprecated old extension system */
export const DEPRECATED_DIR = "deprecated";
const MOVED_INDEX_FILES = ["index.ts", ...INDEX_FILES];

/** @deprecated old extension system */
export const oldEntry = async (folder: string): Promise<string | null> =>
  (await firstFile(join(folder, DEPRECATED_DIR), MOVED_INDEX_FILES)) ??
  firstFile(folder, INDEX_FILES);

/** @deprecated old extension system */
export const oldFile = (folder: string, name: string): string => {
  const moved = join(folder, DEPRECATED_DIR, name);
  return existsSync(moved) ? moved : join(folder, name);
};

/** @deprecated old extension system */
export const isOldEntry = (name: string): boolean =>
  name.startsWith(`${DEPRECATED_DIR}/index.`);
