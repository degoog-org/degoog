import {
  getSettings,
  removeSettingKeys,
  setSettings,
  type SettingValue,
} from "./plugin-settings";
import {
  hasOnlyBindingKeys,
  isShortcutBindingShape,
  parseShortcutsMap,
  type ShortcutBinding,
  type ShortcutActionMeta,
} from "../../../shared/shortcuts";
import { SHORTCUTS_SETTINGS_ID } from "./core-settings-ids";

interface ShortcutsSettings {
  bindings: Record<string, ShortcutBinding>;
}

let cache: ShortcutsSettings | null = null;

const _isStoredBinding = (value: unknown): value is ShortcutBinding =>
  isShortcutBindingShape(value) && hasOnlyBindingKeys(value);

export const clearShortcutsSettingsCache = (): void => {
  cache = null;
};

export const readShortcutsSettings = async (): Promise<ShortcutsSettings> => {
  if (cache) return cache;
  const stored = await getSettings(SHORTCUTS_SETTINGS_ID);
  const bindings: Record<string, ShortcutBinding> = {};
  for (const [id, raw] of Object.entries(stored)) {
    if (typeof raw !== "string") continue;
    try {
      const parsed: unknown = JSON.parse(raw);
      if (!_isStoredBinding(parsed)) continue;
      bindings[id] = parsed;
    } catch {
      continue;
    }
  }
  cache = { bindings };
  return cache;
};

export const writeShortcutsSettings = async (
  settings: ShortcutsSettings,
): Promise<void> => {
  const stored: Record<string, SettingValue> = {};
  for (const [id, binding] of Object.entries(settings.bindings)) {
    stored[id] = JSON.stringify(binding);
  }
  await setSettings(SHORTCUTS_SETTINGS_ID, stored);
  cache = settings;
};

export const forgetShortcutBindings = async (ids: string[]): Promise<void> => {
  await removeSettingKeys(SHORTCUTS_SETTINGS_ID, ids);
  cache = null;
};

export const saveShortcutBindings = async (
  value: unknown,
  actions: ShortcutActionMeta[],
): Promise<Record<string, ShortcutBinding> | null> => {
  const bindings = parseShortcutsMap(value, actions);
  if (!bindings) return null;
  await writeShortcutsSettings({ bindings });
  return bindings;
};
