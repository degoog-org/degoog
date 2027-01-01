import { realpath, stat } from "fs/promises";
import { join, relative, resolve } from "path";
import { logger } from "../logger";

const NS = "module-cache";
const IS_WINDOWS = process.platform === "win32";
const QUERY_MARK = "?";

const _fingerprints = new Map<string, string>();

const normalizeKey = (path: string): string => {
  const slashed = path.replace(/\\/g, "/");
  return IS_WINDOWS ? slashed.toLowerCase() : slashed;
};

const fingerprint = async (file: string): Promise<string | null> => {
  try {
    const info = await stat(file);
    return `${info.mtimeMs}:${info.size}`;
  } catch (err) {
    logger.debug(NS, `cannot fingerprint ${file}`, err);
    return null;
  }
};

const isInScope = (key: string, scope: string, isDir: boolean): boolean => {
  const normalized = normalizeKey(key);
  if (isDir) return normalized.startsWith(`${scope}/`);
  return normalized === scope || normalized.startsWith(`${scope}${QUERY_MARK}`);
};

const scopesOf = async (scopePath: string): Promise<string[]> => {
  const given = resolve(scopePath);
  try {
    return [...new Set([given, await realpath(given)].map(normalizeKey))];
  } catch (err) {
    logger.debug(NS, `cannot find the real path of ${given}`, err);
    return [normalizeKey(given)];
  }
};

const obliviate = async (scopePath: string, isDir: boolean): Promise<number> => {
  const scopes = await scopesOf(scopePath);
  let removed = 0;
  try {
    for (const key of Object.keys(require.cache)) {
      if (!scopes.some((scope) => isInScope(key, scope, isDir))) continue;
      delete require.cache[key];
      removed++;
    }
  } catch (err) {
    logger.error(NS, `failed to evict cached modules for ${scopePath}`, err);
  }
  return removed;
};

export async function evictFolder(dir: string, files: string[]): Promise<void> {
  const linked = resolve(dir);
  const real = await realpath(dir);
  await obliviate(dir, true);
  for (const root of new Set([linked, real])) {
    for (const file of files)
      delete require.cache[join(root, relative(linked, file))];
  }
}

export const refreshModules = async (
  entryFiles: string[],
  scopePath: string,
  evict: boolean,
): Promise<void> => {
  const changed = new Map<string, string>();
  for (const file of entryFiles) {
    const current = await fingerprint(file);
    if (!current) continue;
    const key = normalizeKey(resolve(file));
    const previous = _fingerprints.get(key);
    if (!previous) _fingerprints.set(key, current);
    else if (evict && previous !== current) changed.set(key, current);
  }
  if (changed.size === 0) return;

  const isDir = entryFiles.every(
    (file) => resolve(scopePath) !== resolve(file),
  );
  const removed = await obliviate(scopePath, isDir);
  for (const [key, current] of changed) _fingerprints.set(key, current);
  logger.debug(NS, `evicted ${removed} cached modules for ${scopePath}`);
};
