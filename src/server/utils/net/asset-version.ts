import { Glob } from "bun";
import { stat } from "fs/promises";
import { join } from "path";
import pkg from "../../../../package.json";
import type { LoadedTheme } from "../../extensions/themes/registry";
import {
  getPluginNamespace,
  pluginAssetPath,
  PLUGIN_SCRIPT,
} from "../extension-support/plugin-assets";
import { logger } from "../logger";
import { STATIC_ASSET_CACHE, cssVersion, versionedCacheControl } from "./cache-control";

const PUBLIC_DIR = "src/public";
const VERSION_PLACEHOLDER = "__APP_VERSION__";
const UNVERSIONED = "";
const SCRIPTS_AND_STYLES = new Glob("**/*.{js,mjs,css}");

const _versions = new Map<string, { stamp: string; version: string }>();

const _stampOf = async (path: string): Promise<string> => {
  const info = await stat(path);
  return `${path}:${info.ctimeMs}:${info.size}`;
};

const _versionOf = (scope: string, texts: string[]): string =>
  cssVersion([pkg.version, scope, ...texts].join("\n"));

const _hashFiles = async (paths: string[], scope: string): Promise<string> => {
  const key = paths.join("\n");
  const stamp = [scope, ...(await Promise.all(paths.map(_stampOf)))].join("\n");
  const known = _versions.get(key);
  if (known?.stamp === stamp) return known.version;
  const texts = await Promise.all(paths.map((path) => Bun.file(path).text()));
  const version = _versionOf(scope, texts);
  _versions.set(key, { stamp, version });
  return version;
};

const _orUnversioned = (version: Promise<string>): Promise<string> =>
  version.catch((err) => {
    logger.warn("assets", "could not version files, browsers will revalidate them", err);
    return UNVERSIONED;
  });

const _scriptsAndStyles = async (dir: string): Promise<string[]> => {
  const files = await Array.fromAsync(
    SCRIPTS_AND_STYLES.scan({ cwd: dir, dot: true, followSymlinks: true }),
  );
  return files.sort().map((file) => join(dir, file));
};

const _hashAssets = async (theme: LoadedTheme | null): Promise<string> => {
  const dirs = theme ? [PUBLIC_DIR, theme.dir] : [PUBLIC_DIR];
  const files = await Promise.all(dirs.map(_scriptsAndStyles));
  return _hashFiles(files.flat(), "");
};

export const assetVersion = (theme: LoadedTheme | null): Promise<string> =>
  _orUnversioned(_hashAssets(theme));

export const scriptVersion = (namespace: string, code: string): string =>
  _versionOf(namespace, [code]);

export const pluginScriptVersion = async (folder: string): Promise<string> => {
  const script = pluginAssetPath(folder, PLUGIN_SCRIPT);
  if (!script || !(await Bun.file(script).exists())) return UNVERSIONED;
  return _orUnversioned(_hashFiles([script], getPluginNamespace(folder) ?? ""));
};

export const assetCacheControl = async (
  path: string,
  requested: string | undefined,
  theme: LoadedTheme | null,
): Promise<string> => {
  if (!SCRIPTS_AND_STYLES.match(path.replace(/^\/+/, ""))) {
    return STATIC_ASSET_CACHE;
  }
  return versionedCacheControl(requested, requested && (await assetVersion(theme)));
};

export const fillVersions = async (html: string, theme: LoadedTheme | null): Promise<string> =>
  html
    .replaceAll(`?v=${VERSION_PLACEHOLDER}`, `?v=${await assetVersion(theme)}`)
    .replaceAll(VERSION_PLACEHOLDER, pkg.version);
