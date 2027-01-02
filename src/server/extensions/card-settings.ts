import {
  ExtensionStoreType,
  OUTGOING_TRANSPORT_SETTING_KEY,
  SEARCH_TYPE_OVERRIDE_SETTING_KEY,
  type ExtensionMeta,
  type PluginManifest,
} from "../types/extension";
import {
  getSettings,
  setSettings,
  type SettingValue,
} from "../utils/settings/plugin-settings";
import { allEngineEntries } from "./engines/loader";
import { manifestOf } from "./engines/entries";
import { syncExtSettings } from "./settings-sync";
import { sharedKeysOf, withSharedValues } from "./shared-settings";
import { getTransport } from "./transports/registry";

const CARD_OWNED_KEYS = [
  "disabled",
  "priority",
  "score",
  OUTGOING_TRANSPORT_SETTING_KEY,
  SEARCH_TYPE_OVERRIDE_SETTING_KEY,
];

export interface SharedOnCard {
  manifest: PluginManifest;
  keys: string[];
}

const _manifestFor = (ext: ExtensionMeta): PluginManifest | undefined => {
  if (ext.type === ExtensionStoreType.Transport)
    return getTransport(ext.id)?.pluginManifest;
  if (ext.type !== ExtensionStoreType.Engine) return undefined;
  const entry = allEngineEntries().find((e) => e.id === ext.id);
  return entry && manifestOf(entry);
};

export const sharedOnCard = (ext: ExtensionMeta): SharedOnCard | null => {
  const manifest = _manifestFor(ext);
  if (!manifest) return null;
  const shown = new Set(ext.settingsSchema.map((field) => field.key));
  const keys = [...sharedKeysOf(manifest)].filter(
    (key) => shown.has(key) && !CARD_OWNED_KEYS.includes(key),
  );
  return keys.length > 0 ? { manifest, keys } : null;
};

export const cardValues = (
  id: string,
  shared: SharedOnCard | null,
): Promise<Record<string, SettingValue>> => {
  if (!shared) return getSettings(id);
  const elsewhere = [...sharedKeysOf(shared.manifest)].filter(
    (key) => !shared.keys.includes(key),
  );
  return withSharedValues(id, shared.manifest, new Set(elsewhere));
};

export const lookupValues = (ext: ExtensionMeta): Promise<Record<string, SettingValue>> =>
  withSharedValues(ext.id, _manifestFor(ext));

export async function saveCardSettings(
  id: string,
  merged: Record<string, SettingValue>,
  sent: Record<string, SettingValue>,
  shared: SharedOnCard | null,
): Promise<void> {
  const own = { ...merged };
  const toShare: Record<string, SettingValue> = {};
  for (const key of shared?.keys ?? []) {
    if (key in sent && key in merged) toShare[key] = merged[key];
    delete own[key];
  }
  await setSettings(id, own);
  if (!shared || Object.keys(toShare).length === 0) return;
  await setSettings(shared.manifest.id, toShare);
  await syncExtSettings(shared.manifest.id, await getSettings(shared.manifest.id));
}
