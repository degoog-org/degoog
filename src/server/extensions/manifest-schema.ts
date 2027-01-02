import type { PluginManifest } from "../types/extension";
import type { SettingField } from "../../shared/settings/setting-field";
import { manifestEngineSchema } from "./engines/catalog";
import { getInterceptors } from "./interceptors/registry";
import { manifestTransportSchema } from "./transports/registry";

export const sharedSchema = (
  manifest: PluginManifest | undefined,
  own: SettingField[],
): SettingField[] => {
  if (!manifest) return own;
  const fields = [
    ...(manifest.settingsSchema ?? []),
    ...manifestEngineSchema(manifest.id),
    ...manifestTransportSchema(manifest.id),
    ...own,
    ...getInterceptors()
      .filter((i) => i.pluginManifest?.id === manifest.id)
      .flatMap((i) => i.settingsSchema ?? []),
  ];
  const secrets = new Set(fields.filter((f) => f.secret).map((f) => f.key));
  return fields
    .filter(({ key }, at) => fields.findIndex((other) => other.key === key) === at)
    .map((field) => (secrets.has(field.key) ? { ...field, secret: true } : field));
};
