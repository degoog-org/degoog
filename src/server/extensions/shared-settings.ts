import type { SettingField } from "../../shared/settings/setting-field";
import type { ExtensionMeta, PluginManifest } from "../types/extension";
import { getSettings, type SettingValue } from "../utils/settings/plugin-settings";

export const sharedKeysOf = (manifest: PluginManifest | undefined): Set<string> =>
  new Set((manifest?.settingsSchema ?? []).map((field) => field.key));

export const secretFieldsOf = (
  own: SettingField[],
  manifest: PluginManifest | undefined,
): SettingField[] =>
  [...own, ...(manifest?.settingsSchema ?? [])].filter((field) => field.secret);

export const manifestFieldsFor = (
  own: SettingField[],
  manifest: PluginManifest | undefined,
): SettingField[] => {
  const secrets = new Set(secretFieldsOf(own, manifest).map(({ key }) => key));
  return (manifest?.settingsSchema ?? []).map((field) =>
    secrets.has(field.key) ? { ...field, secret: true } : field,
  );
};

export const withSharedFields = (
  own: SettingField[],
  manifest: PluginManifest | undefined,
): SettingField[] => {
  const ownKeys = new Set(own.map((field) => field.key));
  const shared = (manifest?.settingsSchema ?? []).filter(({ key }) => !ownKeys.has(key));
  const secrets = new Set(secretFieldsOf(own, manifest).map(({ key }) => key));
  return [...own, ...shared].map((field) =>
    secrets.has(field.key) ? { ...field, secret: true } : field,
  );
};

export type CardFields = ReadonlyMap<string, ReadonlySet<string>>;

export const cardFieldsOf = (cards: ExtensionMeta[]): CardFields => {
  const fields = new Map<string, Set<string>>();
  for (const { id, settingsSchema } of cards) {
    const keys = fields.get(id.toLowerCase()) ?? new Set<string>();
    for (const { key } of settingsSchema) keys.add(key);
    fields.set(id.toLowerCase(), keys);
  }
  return fields;
};

export const sharedKeysShownOn = (
  manifest: PluginManifest | undefined,
  cards: CardFields,
): Set<string> => {
  const shown = cards.get(manifest?.id.toLowerCase() ?? "");
  return new Set([...sharedKeysOf(manifest)].filter((key) => shown?.has(key)));
};

export const withSharedValues = async (
  ownId: string,
  manifest: PluginManifest | undefined,
  skip: ReadonlySet<string> = new Set(),
): Promise<Record<string, SettingValue>> => {
  const own = await getSettings(ownId);
  if (!manifest) return own;
  const shared = await getSettings(manifest.id);
  const picked: Record<string, SettingValue> = {};
  for (const key of sharedKeysOf(manifest)) {
    if (key in shared && !skip.has(key)) picked[key] = shared[key];
  }
  return { ...own, ...picked };
};
