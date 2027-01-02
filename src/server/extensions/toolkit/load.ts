import { pathToFileURL } from "url";
import { clearOwnCaches } from "../../utils/cache/cache";
import { evictFolder } from "../../utils/cache/module-cache";
import { logger } from "../../utils/logger";
import { envTruthy } from "../../utils/runtime/env";
import { TOOLKIT_INDEX_FILES, firstFile } from "../entry-files";
import { checkSaved } from "./check";
import { cachePrefix } from "./context";
import { openToolkitFolder } from "./module";
import { ownFiles } from "./own-files";
import { translate } from "./translate";

type CoreModule = Record<string, unknown>;

export interface ToolkitFile {
  fullPath: string;
  base: string;
  entryPath: string;
}

const ONLY_IN_BROWSER =
  /^(window|document|navigator|location|localStorage|sessionStorage|HTMLElement|customElements)\b/;
const IMPORT_LATER =
  'If a library needs the browser, load it inside mount(): await import("./chart.client.js")';

const _running = new Map<string, Promise<CoreModule>>();

export const isWatching = (): boolean => envTruthy("DEGOOG_WATCH");

const _importEntry = async (path: string): Promise<CoreModule> => {
  try {
    return (await import(pathToFileURL(path).href)) as CoreModule;
  } catch (err) {
    if (!(err instanceof ReferenceError) || !ONLY_IN_BROWSER.test(err.message))
      throw err;
    throw new Error(
      `${err.message} on the server, which draws .client files too. ${IMPORT_LATER}`,
      { cause: err },
    );
  }
};

const _import = async ({
  fullPath,
  base,
  entryPath,
}: ToolkitFile): Promise<CoreModule> => {
  await openToolkitFolder(entryPath);
  const mod = await _importEntry(fullPath);
  return translate(mod, base, entryPath);
};

const _importChecked = async (file: ToolkitFile): Promise<CoreModule> => {
  await checkSaved(file.fullPath, file.entryPath);
  return _import(file);
};

export const loadToolkit = (file: ToolkitFile): Promise<CoreModule> => {
  if (!isWatching()) return _import(file);
  const running = _running.get(file.fullPath) ?? _importChecked(file);
  _running.set(file.fullPath, running);
  return running;
};

export const runningEntry = async (dir: string): Promise<string | null> => {
  if (_running.size === 0) return null;
  const path = await firstFile(dir, TOOLKIT_INDEX_FILES);
  return path && _running.has(path) ? path : null;
};

export const loadSaved = async (file: ToolkitFile): Promise<boolean> => {
  try {
    await checkSaved(file.fullPath, file.entryPath);
    await evictFolder(file.entryPath, await ownFiles(file.entryPath));
    const saved = await _import(file);
    _running.set(file.fullPath, Promise.resolve(saved));
    clearOwnCaches(cachePrefix(file.base));
    return true;
  } catch (err) {
    const hasWorked = await _running.get(file.fullPath)?.then(
      () => true,
      () => false,
    );
    const outcome = hasWorked
      ? ", so the last working version keeps running"
      : "";
    logger.warn("extensions", `Failed to load ${file.fullPath}${outcome}`, err);
    return false;
  }
};
