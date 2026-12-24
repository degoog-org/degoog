import type { SettingField } from "../../shared/settings/setting-field";
import { savedProxyUrls } from "../utils/net/outgoing";
import { UNREADABLE_ERROR, proxyLogin, withoutSecrets } from "../utils/net/proxy-url";
import { getAllSettings, type SettingValue } from "../utils/settings/plugin-settings";
import { getInstanceSettings } from "../utils/settings/server-settings";
import { explicitSettingsPasswords } from "../utils/settings/settings-tokens";
import { engineFullSchema } from "./engines/engine-settings";
import { PROXY_OVERRIDE_URLS_FIELD } from "./engines/setting-fields";
import { resolveExtension } from "./resolve";

type Settings = Record<string, SettingValue>;

const _schemaOf = (id: string): SettingField[] => {
  const { engine, ...others } = resolveExtension(id);
  return [
    ...(engine ? engineFullSchema(engine) : []),
    ...Object.values(others).flatMap((target) => target?.settingsSchema ?? []),
  ];
};

const _lines = (value: SettingValue | undefined): string[] =>
  [value].flat().flatMap((entry) => (typeof entry === "string" ? entry.split("\n") : []));

const _secretValues = (id: string, settings: Settings): string[] =>
  _schemaOf(id)
    .filter((field) => field.secret || field.type === "password")
    .flatMap((field) => _lines(settings[field.key]));

const _knownSecrets = async (): Promise<string[]> => {
  const extensions = Object.entries(await getAllSettings()).filter(([id]) => !id.startsWith("__"));
  const proxies = [
    (await getInstanceSettings()).proxyUrls,
    ...extensions.map(([, settings]) => settings[PROXY_OVERRIDE_URLS_FIELD.key]),
  ];
  return [
    ...extensions.flatMap(([id, settings]) => _secretValues(id, settings)),
    ...proxies.flatMap(savedProxyUrls).flatMap(proxyLogin),
    ...explicitSettingsPasswords(),
  ];
};

export const safeToLog = async (err: unknown): Promise<unknown> => {
  try {
    return withoutSecrets(err, await _knownSecrets());
  } catch {
    return UNREADABLE_ERROR;
  }
};
