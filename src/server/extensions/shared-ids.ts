import { readdir } from "fs/promises";
import { ExtensionStoreType } from "../types/extension";
import { getPluginSettingsIds } from "../utils/extension-support/plugin-assets";
import { makeExtID } from "../utils/extension-support/extension-id";
import { logger } from "../utils/logger";
import { autocompleteDir, faviconDir, pluginsDir, shortcutsDir, themesDir } from "../utils/paths";
import { CORE_SETTINGS_IDS } from "../utils/settings/core-settings-ids";
import { manifestOf } from "./engines/entries";
import { allEngineEntries } from "./engines/loader";
import { readReposData } from "./store/persistence";
import { getInstalledTransports } from "./transports/registry";

const NS = "extensions";

export interface SettingsClaim {
  type: ExtensionStoreType;
  folder: string;
  ids: string[];
}

const _claim = (
  type: ExtensionStoreType,
  folder: string,
  ids: (string | undefined)[],
): SettingsClaim => ({
  type,
  folder,
  ids: [...new Set(ids.flatMap((id) => (id ? [id.toLowerCase()] : [])))],
});

const OWN_ID_ONLY = [
  { type: ExtensionStoreType.Theme, dir: themesDir, kind: "theme" },
  { type: ExtensionStoreType.Autocomplete, dir: autocompleteDir, kind: "autocomplete" },
  { type: ExtensionStoreType.Shortcut, dir: shortcutsDir, kind: "shortcut" },
  { type: ExtensionStoreType.Favicon, dir: faviconDir, kind: "favicon" },
] as const;

const _foldersIn = (dir: string): Promise<string[]> =>
  readdir(dir).catch((err) => {
    logger.debug(NS, `no folder at ${dir} to read settings ids from`, err);
    return [];
  });

export const settingsClaims = async (): Promise<SettingsClaim[]> => {
  const plugins = await _foldersIn(pluginsDir());
  const others = await Promise.all(
    OWN_ID_ONLY.map(async ({ type, dir, kind }) =>
      (await _foldersIn(dir())).map((folder) => _claim(type, folder, [makeExtID(folder, kind)])),
    ),
  );
  return [
    ...others.flat(),
    ...plugins.map((folder) =>
      _claim(ExtensionStoreType.Plugin, folder, getPluginSettingsIds(folder)),
    ),
    ...allEngineEntries().map((entry) =>
      _claim(
        ExtensionStoreType.Engine,
        ("folder" in entry && entry.folder) || entry.id,
        [entry.id, manifestOf(entry)?.id],
      ),
    ),
    ...getInstalledTransports().map(({ folder, transport }) =>
      _claim(ExtensionStoreType.Transport, folder, [
        transport.name,
        transport.pluginManifest?.id,
      ]),
    ),
  ];
};

const _isContested = (
  claims: SettingsClaim[],
  sources: Map<string, string>,
): boolean =>
  Object.values(ExtensionStoreType).some((type) => {
    const folders = claims.filter((c) => c.type === type).map((c) => c.folder);
    if (type === ExtensionStoreType.Plugin) return folders.length > 1;
    return new Set(folders.map((f) => sources.get(f) ?? f)).size > 1;
  });

export async function warnSharedIdClashes(): Promise<void> {
  const claims = await settingsClaims();
  const byId = new Map<string, SettingsClaim[]>();
  for (const claim of claims) {
    for (const id of claim.ids) byId.set(id, [...(byId.get(id) ?? []), claim]);
  }
  const { installed } = await readReposData();
  const sources = new Map(installed.map((i) => [i.installedAs, i.repoUrl]));
  for (const [id, claimants] of byId) {
    const names = claimants.map((c) => c.folder).join(", ");
    if (CORE_SETTINGS_IDS.has(id)) {
      logger.warn(NS, `${names} uses the plugin id "${id}", which degoog keeps its own settings under`);
    } else if (_isContested(claimants, sources)) {
      logger.warn(NS, `${names} all use the plugin id "${id}", so they share one set of settings`);
    }
  }
}
