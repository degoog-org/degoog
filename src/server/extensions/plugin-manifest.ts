import type { PluginManifest } from "../types/extension";
import type { SettingField } from "../../shared/settings/setting-field";

const RESERVED_ID_PREFIX = "__";

export const isPluginManifest = (val: unknown): val is PluginManifest =>
  typeof val === "object" &&
  val !== null &&
  typeof (val as PluginManifest).id === "string" &&
  (val as PluginManifest).id.length > 0 &&
  !(val as PluginManifest).id.startsWith(RESERVED_ID_PREFIX) &&
  typeof (val as PluginManifest).name === "string";

export const hookSchema = (hook: {
  settingsSchema?: SettingField[];
  pluginManifest?: PluginManifest;
}): SettingField[] => [
  ...(hook.settingsSchema ?? []),
  ...(hook.pluginManifest?.settingsSchema ?? []),
];
