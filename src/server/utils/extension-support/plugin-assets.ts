/** @deprecated old extension system */
const pluginCss = new SidedMap<string>();
/** @deprecated old extension system */
const scriptFolderSource = new SidedMap<"plugin" | "builtin">();
interface ToolkitFolder extends ToolkitStyles {
  folder: string;
  dir: string;
  t: Translate;
}

const toolkitFolders = new SidedMap<ToolkitFolder>();
const folderSettingsIds = new Map<string, Set<string>>();
/** @deprecated old extension system */
const folderCommandIds = new Map<string, string>();
/** @deprecated old extension system */
const folderNamespaces = new SidedMap<string>();
const extensionDirs = new Map<string, string>();

export function registerExtensionDir(settingsId: string, dir: string): void {
  extensionDirs.set(settingsId, dir);
}

export function getExtensionDir(settingsId: string): string | undefined {
  return extensionDirs.get(settingsId);
}

export function addPluginCss(id: string, css: string): void {
  pluginCss.set(id, css);
}

export function registerPluginScript(
  folderName: string,
  source: "plugin" | "builtin" = "plugin",
  settingsId?: string,
): void {
  scriptFolderSource.set(folderName, source);
  if (settingsId) {
    const existing = folderSettingsIds.get(folderName) ?? new Set();
    existing.add(settingsId);
    folderSettingsIds.set(folderName, existing);
  }
}

export function lockinNameSpace(folderName: string, namespace: string): void {
  folderNamespaces.set(folderName, namespace);
}

export function getPluginNamespace(folderName: string): string | null {
  return folderNamespaces.get(folderName) ?? null;
}

export function lockinSettingsId(folderName: string, settingsId: string): void {
  const existing = folderSettingsIds.get(folderName) ?? new Set();
  existing.add(settingsId);
  folderSettingsIds.set(folderName, existing);
}

/** @deprecated old extension system */
export function noteOldCommand(folderName: string, settingsId: string): void {
  folderCommandIds.set(folderName, settingsId);
}

export function getPluginSettingsIds(folderName: string): string[] {
  const ids = [...(folderSettingsIds.get(folderName) ?? [])];
  const commandId = folderCommandIds.get(folderName);
  return ids.length === 0 && commandId ? [commandId] : ids;
}

const _enabled = async <T>(styles: SidedMap<T>): Promise<T[]> => {
  const parts: T[] = [];
  const entries = [...styles].sort(([a], [b]) => a.localeCompare(b));
  for (const [id, style] of entries) {
    if (!(await isDisabled(id))) parts.push(style);
  }
  return parts;
};

const _joinCss = (parts: string[]): string => parts.filter(Boolean).join("\n");

export const getEnabledPluginCss = async (): Promise<string> =>
  _joinCss(await _enabled(pluginCss));

export const getToolkitStyles = async (): Promise<ToolkitStyles | null> => {
  const styles = await _enabled(toolkitFolders);
  if (styles.length === 0) return null;
  return {
    own: _joinCss(styles.map(({ own }) => own)),
    page: _joinCss(styles.map(({ page }) => page)),
  };
};

export const getToolkitFolders = async (): Promise<Map<string, string>> =>
  new Map(
    (await _enabled(toolkitFolders)).map(({ folder, dir }) => [folder, dir]),
  );

export const getToolkitTranslators = (): {
  namespace: string;
  translator: Translate;
}[] =>
  [...toolkitFolders].flatMap(([, { folder, t }]) => {
    const namespace = getPluginNamespace(folder);
    return namespace ? [{ namespace, translator: t }] : [];
  });

export async function reloadToolkitFolders(
  dirs: string[],
  reload: () => Promise<void>,
): Promise<void> {
  const everyFolder = (): [string, ToolkitFolder][] =>
    everyVersion(() => [...toolkitFolders]);
  const before = new Set(everyFolder().map(([, folder]) => folder));
  await reload();
  for (const [settingsId, folder] of everyFolder()) {
    if (before.has(folder) && dirs.includes(folder.dir))
      toolkitFolders.delete(settingsId);
  }
}

export function getPluginScriptFolders(): string[] {
  return scriptFolderSource.keys();
}

export function prunePluginAssets(pluginRoot: string): void {
  for (const [settingsId, dir] of extensionDirs) {
    if (existsSync(dir)) continue;
    extensionDirs.delete(settingsId);
    pluginCss.delete(settingsId);
    toolkitFolders.delete(settingsId);
  }
  /** @deprecated old extension system */
  for (const [folder, source] of everyVersion(() => [...scriptFolderSource])) {
    if (
      source !== "plugin" ||
      existsSync(oldFile(join(pluginRoot, folder), PLUGIN_SCRIPT))
    )
      continue;
    scriptFolderSource.delete(folder);
  }
}

export function getScriptFolderSource(
  folder: string,
): "plugin" | "builtin" | null {
  return scriptFolderSource.get(folder) ?? null;
}

export const pluginAssetPath = (
  folder: string,
  rest: string,
): string | null => {
  const root =
    getScriptFolderSource(folder) === "builtin"
      ? commandBuiltinsDir
      : pluginsDir();
  const path = resolveContained(root, folder, rest);
  /** @deprecated old extension system */
  return path && oldFile(join(root, folder), rest);
};

import { existsSync } from "fs";
import { join } from "path";
import { commandBuiltinsDir } from "../../extensions/commands/builtins-dir";
import { oldFile } from "../../extensions/deprecated/files";
import { everyVersion } from "../../extensions/deprecated/side";
import { SidedMap } from "../../extensions/deprecated/sided-map";
import { isLoadingToolkit } from "../../extensions/folder-loader";
import {
  readToolkitStyles,
  type ToolkitStyles,
} from "../../extensions/toolkit/styles";
import { pluginsDir, resolveContained } from "../paths";
import { hookSchema } from "../../extensions/plugin-manifest";
import type {
  PluginContext,
  PluginManifest,
  Translate,
} from "../../types/extension";
import type { SettingField } from "../../../shared/settings/setting-field";
import { createCache, useCache } from "../cache/cache";
import { loadWords } from "../../extensions/toolkit/words";
import { proxyScoreboard } from "../net/proxy-scoreboard";
import { getBasePath } from "../net/base-url";
import { outgoingFetch } from "../net/outgoing";
import { buildSignedProxyUrl, signFaviconUrl } from "../net/proxy-sign";
import {
  getSettings,
  isDisabled,
  mergeDefaults,
  type SettingValue,
} from "../settings/plugin-settings";

type PluginLike = {
  init?: (ctx: PluginContext) => void | Promise<void>;
  configure?: (settings: Record<string, SettingValue>) => void;
  settingsSchema?: SettingField[];
  pluginManifest?: PluginManifest;
};

const _initedPlugins = new WeakSet<object>();

export const PLUGIN_API_PREFIX = "/api/plugin";
export const PLUGIN_SCRIPT = "script.js";

const buildApiBase = (pluginId: string): string =>
  `${getBasePath()}${PLUGIN_API_PREFIX}/${pluginId}`;

export const buildRouteUrl = (pluginId: string, path = ""): string => {
  const apiBase = buildApiBase(pluginId);
  const suffix = String(path || "").replace(/^\/+/, "");
  return suffix ? `${apiBase}/${suffix}` : apiBase;
};

export async function loadPluginAssets(
  entryPath: string,
  folderName: string,
  settingsId: string,
  source: "plugin" | "builtin" = "plugin",
): Promise<string> {
  registerExtensionDir(settingsId, entryPath);
  if (isLoadingToolkit()) {
    const styles = await readToolkitStyles(entryPath, folderName);
    const t = await loadWords(entryPath);
    toolkitFolders.set(settingsId, {
      ...styles,
      folder: folderName,
      dir: entryPath,
      t,
    });
    return "";
  }
  const { readFile, stat } = await import("fs/promises");
  /** @deprecated old extension system */
  const fileOf = (name: string): string => oldFile(entryPath, name);
  const template = await readFile(fileOf("template.html"), "utf-8").catch(
    () => "",
  );
  const css = await readFile(fileOf("style.css"), "utf-8").catch(() => "");
  if (css) addPluginCss(settingsId, css);
  const hasScript = await stat(fileOf(PLUGIN_SCRIPT)).catch(() => null);
  if (hasScript?.isFile()) registerPluginScript(folderName, source, settingsId);
  return template;
}

export const buildPluginContext = (
  pluginId: string,
  dir: string,
  template = "",
): PluginContext => ({
  id: pluginId,
  pluginId,
  apiBase: buildApiBase(pluginId),
  routeUrl: (path = "") => buildRouteUrl(pluginId, path),
  dir,
  template,
  readFile: async (filename: string) => {
    const { readFile } = await import("fs/promises");
    /** @deprecated old extension system */
    return readFile(oldFile(dir, filename), "utf-8");
  },
  signProxyUrl: buildSignedProxyUrl,
  signFaviconUrl,
  fetch: outgoingFetch as PluginContext["fetch"],
  searchTypes: async () => {
    const { getInstalledSearchTypes } =
      await import("../../extensions/engines/catalog");
    const types = await getInstalledSearchTypes();
    return ["web", ...types.filter((t) => t !== "web")];
  },
  createCache,
  useCache,
  proxies: proxyScoreboard,
});

export async function initPlugin(
  plugin: PluginLike,
  entryPath: string,
  settingsId: string,
  template: string,
  options: { pluginId: string },
): Promise<void> {
  const { pluginId } = options;
  registerExtensionDir(settingsId, entryPath);
  const alreadyInited = _initedPlugins.has(plugin as object);
  if (plugin.init && !alreadyInited) {
    await Promise.resolve(
      plugin.init(buildPluginContext(pluginId, entryPath, template)),
    );
    _initedPlugins.add(plugin as object);
  }
  const schema = hookSchema(plugin);
  if (plugin.configure && schema.length > 0) {
    const stored = await getSettings(settingsId);
    plugin.configure(mergeDefaults(stored, schema));
  }
}
