import type { SettingField } from "../../shared/settings/setting-field";
import { logger } from "../utils/logger";
import { savedProxyUrls } from "../utils/net/outgoing";
import { proxyPassword, withoutSecrets } from "../utils/net/proxy-url";
import { getAllSettings, type SettingValue } from "../utils/settings/plugin-settings";
import { getInstanceSettings } from "../utils/settings/server-settings";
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

const _proxyPasswords = (saved: SettingValue | undefined): string[] =>
  savedProxyUrls(saved).map(proxyPassword);

const _extensionSecrets = ([id, settings]: [string, Settings]): string[] => {
  try {
    return _schemaOf(id)
      .filter((field) => field.secret || field.type === "password")
      .flatMap((field) => _lines(settings[field.key]))
      .concat(_proxyPasswords(settings[PROXY_OVERRIDE_URLS_FIELD.key]));
  } catch (err) {
    logger.debug("settings", `could not tell which settings of ${id} are secret`, err);
    return [];
  }
};

const _knownSecrets = async (): Promise<string[]> => {
  const extensions = Object.entries(await getAllSettings()).filter(([id]) => !id.startsWith("__"));
  const { proxyUrls } = await getInstanceSettings();
  return [...extensions.flatMap(_extensionSecrets), ..._proxyPasswords(proxyUrls)];
};

const _nameOnly = (err: unknown): string =>
  `${err instanceof Error ? err.name : typeof err}, its text is left out because the saved secrets could not be read`;

export const safeToLog = async (err: unknown): Promise<unknown> => {
  let secrets: string[];
  try {
    secrets = await _knownSecrets();
  } catch {
    return _nameOnly(err);
  }
  return withoutSecrets(err, secrets);
};
