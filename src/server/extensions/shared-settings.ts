import type { SettingField } from "../../shared/settings/setting-field";
import type { PluginManifest } from "../types/extension";
import { getSettings, type SettingValue } from "../utils/settings/plugin-settings";

export const sharedKeysOf = (manifest: PluginManifest | undefined): Set<string> =>
  new Set((manifest?.settingsSchema ?? []).map((field) => field.key));

export const withSharedFields = (
  own: SettingField[],
  manifest: PluginManifest | undefined,
): SettingField[] => {
  const ownKeys = new Set(own.map((field) => field.key));
  const shared = (manifest?.settingsSchema ?? []).filter(({ key }) => !ownKeys.has(key));
  return [...own, ...shared];
};

export const secretFieldsOf = (
  own: SettingField[],
  manifest: PluginManifest | undefined,
): SettingField[] =>
  [...own, ...(manifest?.settingsSchema ?? [])].filter((field) => field.secret);

export const isOnPluginCard = (
  manifest: PluginManifest | undefined,
  pluginCards: ReadonlySet<string>,
): boolean => !!manifest && pluginCards.has(manifest.id.toLowerCase());

export const withSharedValues = async (
  ownId: string,
  manifest: PluginManifest | undefined,
): Promise<Record<string, SettingValue>> => {
  const own = await getSettings(ownId);
  if (!manifest) return own;
  const shared = await getSettings(manifest.id);
  const picked: Record<string, SettingValue> = {};
  for (const key of sharedKeysOf(manifest)) {
    if (key in shared) picked[key] = shared[key];
  }
  return { ...own, ...picked };
};
