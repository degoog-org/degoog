const pluginCss = new Map<string, string>();
const scriptFolderSource = new Map<string, "plugin" | "builtin">();
const folderSettingsIds = new Map<string, Set<string>>();
const folderNamespaces = new Map<string, string>();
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

export function getPluginSettingsIds(folderName: string): string[] {
  return [...(folderSettingsIds.get(folderName) ?? [])];
}

export const getEnabledPluginCss = async (): Promise<string> => {
  const parts: string[] = [];
  const entries = [...pluginCss].sort(([a], [b]) => a.localeCompare(b));
  for (const [id, css] of entries) {
    if (await isDisabled(id)) continue;
    parts.push(css);
  }
  return parts.join("\n");
};

export function getPluginScriptFolders(): string[] {
  return Array.from(scriptFolderSource.keys());
}

export function prunePluginAssets(pluginRoot: string): void {
  for (const [settingsId, dir] of extensionDirs) {
    if (existsSync(dir)) continue;
    extensionDirs.delete(settingsId);
    pluginCss.delete(settingsId);
  }
  for (const [folder, source] of scriptFolderSource) {
    if (source !== "plugin" || existsSync(join(pluginRoot, folder, PLUGIN_SCRIPT))) continue;
    scriptFolderSource.delete(folder);
  }
}

export function getScriptFolderSource(
  folder: string,
): "plugin" | "builtin" | null {
  return scriptFolderSource.get(folder) ?? null;
}

export const pluginAssetPath = (folder: string, rest: string): string | null =>
  resolveContained(
    getScriptFolderSource(folder) === "builtin"
      ? commandBuiltinsDir
      : pluginsDir(),
    folder,
    rest,
  );

import { existsSync } from "fs";
import { join } from "path";
import { commandBuiltinsDir } from "../../extensions/commands/builtins-dir";
import { pluginsDir, resolveContained } from "../paths";
import { hookSchema } from "../../extensions/plugin-manifest";
import type { PluginContext, PluginManifest } from "../../types/extension";
import type { SettingField } from "../../../shared/settings/setting-field";
import { createCache, useCache } from "../cache/cache";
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
  const { readFile, stat } = await import("fs/promises");
  const template = await readFile(
    join(entryPath, "template.html"),
    "utf-8",
  ).catch(() => "");
  const css = await readFile(join(entryPath, "style.css"), "utf-8").catch(
    () => "",
  );
  if (css) addPluginCss(settingsId, css);
  const hasScript = await stat(join(entryPath, PLUGIN_SCRIPT)).catch(() => null);
  if (hasScript?.isFile()) registerPluginScript(folderName, source, settingsId);
  return template;
}

export async function initPlugin(
  plugin: PluginLike,
  entryPath: string,
  settingsId: string,
  template: string,
  options: { pluginId: string },
): Promise<void> {
  const { readFile } = await import("fs/promises");
  const { pluginId } = options;
  registerExtensionDir(settingsId, entryPath);
  const alreadyInited = _initedPlugins.has(plugin as object);
  if (plugin.init && !alreadyInited) {
    const ctx: PluginContext = {
      id: pluginId,
      pluginId,
      apiBase: buildApiBase(pluginId),
      routeUrl: (path = "") => buildRouteUrl(pluginId, path),
      dir: entryPath,
      template,
      readFile: (filename: string) =>
        readFile(join(entryPath, filename), "utf-8"),
      signProxyUrl: buildSignedProxyUrl,
      signFaviconUrl,
      fetch: outgoingFetch as PluginContext["fetch"],
      searchTypes: async () => {
        const { getInstalledSearchTypes } = await import("../../extensions/engines/catalog");
        const types = await getInstalledSearchTypes();
        return ["web", ...types.filter((t) => t !== "web")];
      },
      createCache,
      useCache,
      proxies: proxyScoreboard,
    };
    await Promise.resolve(plugin.init(ctx));
    _initedPlugins.add(plugin as object);
  }
  const schema = hookSchema(plugin);
  if (plugin.configure && schema.length > 0) {
    const stored = await getSettings(settingsId);
    plugin.configure(mergeDefaults(stored, schema));
  }
}
