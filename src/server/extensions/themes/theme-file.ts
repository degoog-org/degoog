import { existsSync } from "fs";
import { basename, join } from "path";
import { logger } from "../../utils/logger";
import { resolveChild, resolveRealChild } from "../../utils/paths";

const _refused = new Set<string>();

const _warnOnce = (dir: string, file: string): void => {
  const path = join(dir, file);
  if (_refused.has(path)) return;
  _refused.add(path);
  logger.warn(
    "themes",
    `theme ${basename(dir)}: ${JSON.stringify(file)} was ignored, it is outside the theme's folder`,
  );
};

export const resolveThemeFile = (
  dir: string,
  ...parts: string[]
): string | null => {
  const file = join(".", ...parts);
  const path = resolveRealChild(dir, file);
  if (path) return path;
  if (!resolveChild(dir, file) || existsSync(join(dir, file)))
    _warnOnce(dir, file);
  return null;
};
