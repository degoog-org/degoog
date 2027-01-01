import { readdir, stat } from "fs/promises";
import { join } from "path";
import { ExtensionStoreType } from "../../types/extension";
import { reloadToolkitFolders } from "../../utils/extension-support/plugin-assets";
import { logger } from "../../utils/logger";
import { pluginsDir } from "../../utils/paths";
import { buildForBrowser } from "../../render/toolkit-scripts";
import { TOOLKIT_INDEX_FILES, firstFile } from "../entry-files";
import { STORE_TYPE_SPECS } from "../store/store-types";
import { isWatching, loadSaved } from "./load";
import { ownFiles } from "./own-files";

const LOOK_EVERY_MS = 500;

type Stamps = Map<string, string>;

const _stampOf = async (dir: string): Promise<string> => {
  const stamps = (await ownFiles(dir)).map(async (path) => {
    const info = await stat(path).catch(() => null);
    return `${path}:${info?.mtimeMs}:${info?.size}`;
  });
  return (await Promise.all(stamps)).join("\n");
};

const _readStamps = async (): Promise<Stamps> => {
  const stamps: Stamps = new Map();
  for (const folder of await readdir(pluginsDir()).catch(() => [])) {
    const dir = join(pluginsDir(), folder);
    if (await firstFile(dir, TOOLKIT_INDEX_FILES))
      stamps.set(folder, await _stampOf(dir));
  }
  return stamps;
};

const _load = async (folder: string): Promise<boolean> => {
  const entryPath = join(pluginsDir(), folder);
  const fullPath = await firstFile(entryPath, TOOLKIT_INDEX_FILES);
  return fullPath ? loadSaved({ fullPath, base: folder, entryPath }) : true;
};

async function _reload(folders: string[]): Promise<void> {
  const loaded = await Promise.all(folders.map(_load));
  const saved = folders.filter((_, index) => loaded[index]);
  if (saved.length === 0) return;
  const dirs = saved.map((folder) => join(pluginsDir(), folder));
  await reloadToolkitFolders(dirs, () =>
    STORE_TYPE_SPECS[ExtensionStoreType.Plugin].reload(false),
  );
  await Promise.all(saved.map(buildForBrowser));
}

export async function watchSaves(
  started: Promise<void>,
  lookEveryMs = LOOK_EVERY_MS,
): Promise<void> {
  if (!isWatching()) return started;
  const running = await _readStamps();
  let before = running;

  const look = async (): Promise<void> => {
    const now = await _readStamps();
    const settled = [...new Set([...running.keys(), ...now.keys()])].filter(
      (folder) =>
        now.get(folder) !== running.get(folder) &&
        now.get(folder) === before.get(folder),
    );
    before = now;
    for (const folder of settled) {
      const stamp = now.get(folder);
      if (stamp === undefined) running.delete(folder);
      else running.set(folder, stamp);
    }
    await _reload(settled);
  };

  const lookAgain = (): void => {
    setTimeout(() => {
      look()
        .catch((err: unknown) =>
          logger.warn("extensions", "could not reload what was saved", err),
        )
        .finally(lookAgain);
    }, lookEveryMs).unref();
  };

  await started;
  logger.info("extensions", `Watching ${pluginsDir()} for saves`);
  lookAgain();
}
