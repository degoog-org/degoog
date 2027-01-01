import type { Dirent } from "fs";
import { readdir } from "fs/promises";
import { join } from "path";

const CODE_STYLES_OR_LOCALE =
  /\.(?:[cm]?[jt]sx?|css)$|[\\/]locales[\\/][^\\/]+\.json$/;
const PACKAGES = "node_modules";

export const ownFiles = async (dir: string): Promise<string[]> => {
  const entries: Dirent[] = await readdir(dir, { withFileTypes: true }).catch(
    () => [],
  );
  const found = await Promise.all(
    entries.map(async (entry) => {
      const path = join(dir, entry.name);
      if (!entry.isDirectory())
        return CODE_STYLES_OR_LOCALE.test(path) ? [path] : [];
      return entry.name.startsWith(".") || entry.name === PACKAGES
        ? []
        : ownFiles(path);
    }),
  );
  return found.flat().sort();
};
