import type { SearchEngine } from "../../types/extension";
import type { SettingField } from "../../../shared/settings/setting-field";
import {
  mergeDefaults,
  type SettingValue,
} from "../../utils/settings/plugin-settings";
import { manifestOf, type AnyEngineEntry } from "./entries";
import { isFieldVisible } from "../../../shared/settings/visible-when";
import { withSharedFields, withSharedValues } from "../shared-settings";

export const engineFullSchema = (instance: SearchEngine): SettingField[] =>
  withSharedFields(instance.settingsSchema ?? [], instance.pluginManifest);

export const mergedSettings = (
  entry: AnyEngineEntry,
): Promise<Record<string, SettingValue>> =>
  withSharedValues(entry.id, manifestOf(entry));

export const configureEngine = async (entry: AnyEngineEntry): Promise<void> => {
  const { instance } = entry;
  const schema = engineFullSchema(instance);
  if (!instance.configure || schema.length === 0) return;
  instance.configure(mergeDefaults(await mergedSettings(entry), schema));
};

export const engineRequiresConfig = (engine: SearchEngine): boolean =>
  engineFullSchema(engine).some((f) => f.required === true);

export const hasRequiredConfig = async (
  entry: AnyEngineEntry,
): Promise<boolean> => {
  const schema = engineFullSchema(entry.instance);
  const required = schema.filter((f) => f.required);
  if (required.length === 0) return true;
  const stored = await mergedSettings(entry);
  return required.every((f) => {
    if (!isFieldVisible(f, schema, stored)) return true;
    const v = stored[f.key];
    if (Array.isArray(v)) return v.length > 0;
    return typeof v === "string" && v.trim() !== "";
  });
};
