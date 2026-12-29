import { join } from "path";
import type { InstalledItem, ReposData } from "../../types/store";
import { ExtensionStoreType } from "../../types/extension";
import { resolveRealChild } from "../../utils/paths";
import { isScreenshotFile, listScreenshots } from "../store/item-files";
import { getRepoByUrl, getStoreDir, readReposData } from "../store/persistence";

const _firstScreenshot = async (data: ReposData, item: InstalledItem): Promise<string | null> => {
  const repo = getRepoByUrl(data, item.repoUrl);
  if (!repo) return null;
  const repoDir = join(getStoreDir(), repo.localPath);
  const [first] = await listScreenshots(join(repoDir, item.itemPath));
  if (!first) return null;
  const path = resolveRealChild(repoDir, item.itemPath, "screenshots", first);
  return path && isScreenshotFile(path) ? path : null;
};

const _installedThemes = (data: ReposData): InstalledItem[] =>
  data.installed.filter((item) => item.type === ExtensionStoreType.Theme);

export const getThemeThumbnail = async (themeId: string): Promise<string | null> => {
  const data = await readReposData();
  const item = _installedThemes(data).find((theme) => theme.installedAs === themeId);
  return item ? _firstScreenshot(data, item) : null;
};

export const listThemesWithThumbnail = async (): Promise<Set<string>> => {
  const data = await readReposData();
  const found = await Promise.all(
    _installedThemes(data).map(async (item) =>
      (await _firstScreenshot(data, item)) ? [item.installedAs] : [],
    ),
  );
  return new Set(found.flat());
};
