import { readdir } from "fs/promises";
import { ExtensionStoreType } from "../types/extension";
import { getPluginSettingsIds } from "../utils/extension-support/plugin-assets";
import { makeExtID } from "../utils/extension-support/extension-id";
import { logger } from "../utils/logger";
import { pluginsDir } from "../utils/paths";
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

export const settingsClaims = async (): Promise<SettingsClaim[]> => {
  const plugins = await readdir(pluginsDir()).catch((err) => {
    logger.debug(NS, "no plugins folder to read settings ids from", err);
    return [] as string[];
  });
  return [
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

export const isClaimOf = (
  claim: SettingsClaim,
  type: ExtensionStoreType,
  installedAs: string,
): boolean =>
  claim.type === type &&
  (claim.folder === installedAs ||
    (type === ExtensionStoreType.Transport &&
      claim.ids.includes(makeExtID(installedAs, "transport"))));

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
