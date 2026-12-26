import { Glob } from "bun";
import { stat } from "fs/promises";
import { join } from "path";
import pkg from "../../../../package.json";
import { getActiveTheme } from "../../extensions/themes/registry";
import { STATIC_ASSET_CACHE, cssVersion, versionedCacheControl } from "./cache-control";

const PUBLIC_DIR = "src/public";
const VERSION_PLACEHOLDER = "__APP_VERSION__";
const SCRIPTS_AND_STYLES = new Glob("**/*.{js,mjs,css}");

const _versions = new Map<string, { stamp: string; version: string }>();

const _stampOf = async (path: string): Promise<string> => {
  const info = await stat(path);
  return `${path}:${info.mtimeMs}:${info.size}`;
};

export const filesVersion = async (paths: string[]): Promise<string> => {
  const key = paths.join("\n");
  const stamp = (await Promise.all(paths.map(_stampOf))).join("\n");
  const known = _versions.get(key);
  if (known?.stamp === stamp) return known.version;
  const texts = await Promise.all(paths.map((path) => Bun.file(path).text()));
  const version = cssVersion([pkg.version, ...texts].join("\n"));
  _versions.set(key, { stamp, version });
  return version;
};

const _scriptsAndStyles = async (dir: string): Promise<string[]> => {
  const files = await Array.fromAsync(SCRIPTS_AND_STYLES.scan({ cwd: dir }));
  return files.sort().map((file) => join(dir, file));
};

export const assetVersion = async (): Promise<string> => {
  const theme = await getActiveTheme();
  const dirs = theme ? [PUBLIC_DIR, theme.dir] : [PUBLIC_DIR];
  return filesVersion((await Promise.all(dirs.map(_scriptsAndStyles))).flat());
};

export const assetCacheControl = async (
  path: string,
  requested: string | undefined,
): Promise<string> =>
  SCRIPTS_AND_STYLES.match(path.replace(/^\/+/, ""))
    ? versionedCacheControl(requested, await assetVersion())
    : STATIC_ASSET_CACHE;

export const fillVersions = async (html: string): Promise<string> =>
  html
    .replaceAll(`?v=${VERSION_PLACEHOLDER}`, `?v=${await assetVersion()}`)
    .replaceAll(VERSION_PLACEHOLDER, pkg.version);
