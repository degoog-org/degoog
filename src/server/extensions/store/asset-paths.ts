import { basename, join } from "path";
import { resolveRealChild } from "../../utils/paths";
import { isScreenshotFile } from "./item-files";
import { getStoreDir } from "./persistence";

const REPO_ASSET_EXT = /\.(png|jpeg|jpg|gif|webp|svg)$/i;
const SAFE_REPO_SLUG = /^[A-Za-z0-9_-]+$/;

const _isRepoAsset = (file: string): boolean => REPO_ASSET_EXT.test(file);

const _findPicture = (
  repoSlug: string,
  isPicture: (file: string) => boolean,
  ...parts: string[]
): string | null => {
  if (!SAFE_REPO_SLUG.test(repoSlug)) return null;
  const found = resolveRealChild(join(getStoreDir(), repoSlug), ...parts);
  return found && isPicture(found) ? found : null;
};

export const resolveScreenshotPath = (
  repoSlug: string,
  itemPath: string,
  filename: string,
): string | null =>
  basename(filename) === filename
    ? _findPicture(repoSlug, isScreenshotFile, itemPath, "screenshots", filename)
    : null;

export const resolveRepoAssetPath = (repoSlug: string, relativePath: string): string | null =>
  _findPicture(repoSlug, _isRepoAsset, relativePath.replace(/^\/+/, "").trim());
