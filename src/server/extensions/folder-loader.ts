import { AsyncLocalStorage } from "node:async_hooks";
import { readdir, stat } from "fs/promises";
import { join, resolve } from "path";
import { pathToFileURL } from "url";
import { refreshModules } from "../utils/cache/module-cache";
import { logger } from "../utils/logger";
import { pluginsDir } from "../utils/paths";
import { oldEntry } from "./deprecated/files";
import { keepPanelCards } from "./deprecated/panel-card";
import { sideAmong } from "./deprecated/versions";
import { onSide, type Side } from "./deprecated/side";
import {
  INDEX_FILES,
  TOOLKIT_INDEX_FILES,
  firstFile,
  toolkitEntry,
} from "./entry-files";
import { loadToolkit, runningEntry } from "./toolkit/load";
import { TOOLKIT_NAME } from "./toolkit/name";

const FLAT_FILE_EXT = /\.(js|ts|mjs|cjs)$/;

interface ExtensionFile {
  fullPath: string;
  base: string;
  entryPath: string;
  scope: string;
  toolkit: boolean;
  /** @deprecated old extension system */
  oldOnly?: boolean;
}

export interface LoadedExtension extends ExtensionFile {
  mod: Record<string, unknown>;
  /** @deprecated old extension system */
  side?: Side;
}

interface LoadOptions {
  debugTag: string;
  allowFlatFiles?: boolean;
  evict?: boolean;
}

const _loading = new AsyncLocalStorage<LoadedExtension>();

export const isLoadingToolkit = (): boolean =>
  _loading.getStore()?.toolkit === true;

export const whileLoading = <T>(extension: LoadedExtension, run: () => T): T =>
  _loading.run(extension, () =>
    /** @deprecated old extension system */
    onSide(extension.side, run),
  );

const _skipped = new Set<string>();

async function _tellSkipped(folder: string): Promise<void> {
  const path = await firstFile(folder, TOOLKIT_INDEX_FILES);
  if (!path || _skipped.has(path)) return;
  _skipped.add(path);
  logger.warn(
    "extensions",
    `${path} is not loaded, because nothing in it comes from "${TOOLKIT_NAME}"`,
  );
}

const _findInFolder = async (
  rootDir: string,
  base: string,
): Promise<ExtensionFile[]> => {
  const entryPath = join(rootDir, base);
  const inPlugins = resolve(rootDir) === resolve(pluginsDir());
  const toolkit = inPlugins
    ? ((await toolkitEntry(entryPath)) ?? (await runningEntry(entryPath)))
    : null;
  const files = [
    /** @deprecated old extension system */
    inPlugins
      ? await oldEntry(entryPath)
      : await firstFile(entryPath, INDEX_FILES),
    toolkit,
  ];
  if (inPlugins && !files.some(Boolean)) await _tellSkipped(entryPath);
  return files.flatMap((fullPath) =>
    fullPath
      ? [
          {
            fullPath,
            base,
            entryPath,
            scope: entryPath,
            toolkit: fullPath === toolkit,
            /** @deprecated old extension system */
            oldOnly: inPlugins && !toolkit,
          },
        ]
      : [],
  );
};

const _find = async (
  rootDir: string,
  entryName: string,
  allowFlatFiles: boolean,
): Promise<ExtensionFile[]> => {
  const fullPath = join(rootDir, entryName);
  const found = await stat(fullPath).catch(() => null);
  if (found?.isDirectory()) return _findInFolder(rootDir, entryName);
  if (!allowFlatFiles || !found?.isFile() || !FLAT_FILE_EXT.test(entryName))
    return [];
  const base = entryName.replace(FLAT_FILE_EXT, "");
  return [
    {
      fullPath,
      base,
      entryPath: join(rootDir, base),
      scope: fullPath,
      toolkit: false,
    },
  ];
};

const _warned = new Map<string, string>();

function _warnOnce(tag: string, file: ExtensionFile, err: unknown): void {
  const reason = String(err);
  if (_warned.get(file.fullPath) === reason) return;
  _warned.set(file.fullPath, reason);
  logger.warn(
    file.toolkit ? "extensions" : tag,
    `Failed to load ${file.fullPath}`,
    err,
  );
}

const _import = async (
  file: ExtensionFile,
): Promise<Record<string, unknown>> => {
  if (file.toolkit) return loadToolkit(file);
  return (await import(pathToFileURL(file.fullPath).href)) as Record<
    string,
    unknown
  >;
};

const _load = async (
  file: ExtensionFile,
  debugTag: string,
): Promise<LoadedExtension | null> => {
  try {
    return { ...file, mod: await _import(file) };
  } catch (err) {
    _warnOnce(debugTag, file, err);
    return null;
  }
};

const _loadVersions = async (
  versions: ExtensionFile[],
  { debugTag, evict = false }: LoadOptions,
): Promise<(LoadedExtension | null)[]> => {
  if (versions.length === 0) return [];
  await refreshModules(
    versions.map(({ fullPath }) => fullPath),
    versions[0].scope,
    evict,
  );
  return Promise.all(versions.map((file) => _load(file, debugTag)));
};

export const loadFolders = async (
  rootDir: string,
  options: LoadOptions,
): Promise<LoadedExtension[]> => {
  let entries: string[];
  try {
    entries = (await readdir(rootDir)).sort((a, b) => a.localeCompare(b));
  } catch (err) {
    logger.debug(
      options.debugTag,
      `Failed to read registry dir ${rootDir}`,
      err,
    );
    return [];
  }
  const files = await Promise.all(
    entries.map((name) =>
      _find(rootDir, name, options.allowFlatFiles ?? false),
    ),
  );
  const loaded = (
    await Promise.all(files.map((versions) => _loadVersions(versions, options)))
  )
    .flat()
    .filter((extension) => extension !== null);
  for (const extension of loaded) {
    /** @deprecated old extension system */
    extension.side = sideAmong(loaded, extension);
  }
  /** @deprecated old extension system */
  keepPanelCards(loaded);
  return loaded;
};
