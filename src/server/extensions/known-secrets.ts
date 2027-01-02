import type { SettingField } from "../../shared/settings/setting-field";
import type { PluginManifest } from "../types/extension";
import { logger } from "../utils/logger";
import { savedProxyUrls } from "../utils/net/outgoing";
import { proxyPassword, withoutSecrets } from "../utils/net/proxy-url";
import { didSettingsLoadFail, getAllSettings, type SettingValue } from "../utils/settings/plugin-settings";
import { getInstanceSettings } from "../utils/settings/server-settings";
import { cardOfPanel } from "./deprecated/panel-card";
import { engineFullSchema } from "./engines/engine-settings";
import { PROXY_OVERRIDE_URLS_FIELD } from "./engines/setting-fields";
import { resolveExtension } from "./resolve";
import { manifestTransportSchema } from "./transports/registry";
import { withoutAddresses } from "./toolkit/errors";

type Settings = Record<string, SettingValue>;

const _listed = (schema: SettingField[] | undefined): SettingField[] => {
  if (schema === undefined || Array.isArray(schema)) return schema ?? [];
  throw new TypeError("settingsSchema is not a list");
};

const _manifestSchema = (target: object | null): SettingField[] | undefined =>
  (target as { pluginManifest?: PluginManifest } | null)?.pluginManifest?.settingsSchema;

const _ownSchemaOf = (id: string): SettingField[] => {
  const { engine, ...others } = resolveExtension(id);
  return [
    ...(engine ? engineFullSchema(engine) : []),
    ...Object.values(others).flatMap((target) => [
      ..._listed(target?.settingsSchema),
      ..._listed(_manifestSchema(target)),
    ]),
    ...manifestTransportSchema(id),
  ];
};

const _schemaOf = (id: string): SettingField[] => {
  /** @deprecated old extension system */
  const card = cardOfPanel(id);
  return [..._ownSchemaOf(id), ...(card ? _ownSchemaOf(card) : [])];
};

const _lines = (value: SettingValue | undefined): string[] =>
  [value].flat().flatMap((entry) => (typeof entry === "string" ? entry.split("\n") : []));

const _proxyPasswords = (saved: SettingValue | undefined): string[] =>
  savedProxyUrls(saved).map(proxyPassword);

const _errorName = (err: unknown): string => (err instanceof Error ? err.name : typeof err);

const _secretValues = (id: string, settings: Settings): string[] => {
  try {
    return _schemaOf(id)
      .filter((field) => field.secret || field.type === "password")
      .flatMap((field) => _lines(settings[field.key]));
  } catch (err) {
    logger.debug("settings", `could not tell which settings of ${id} are secret, hiding all of them: ${_errorName(err)}`);
    return Object.values(settings).flatMap(_lines);
  }
};

const _extensionSecrets = ([id, settings]: [string, Settings]): string[] => [
  ..._secretValues(id, settings),
  ..._proxyPasswords(settings[PROXY_OVERRIDE_URLS_FIELD.key]),
];

const _knownSecrets = async (): Promise<string[]> => {
  const extensions = Object.entries(await getAllSettings()).filter(([id]) => !id.startsWith("__"));
  const { proxyUrls } = await getInstanceSettings();
  return [...extensions.flatMap(_extensionSecrets), ..._proxyPasswords(proxyUrls)];
};

const _nameOnly = (err: unknown): string =>
  `${_errorName(err)}, its text is left out because the saved secrets could not be read`;

export const safeToLog = async (err: unknown): Promise<unknown> => {
  let secrets: string[];
  try {
    secrets = await _knownSecrets();
  } catch {
    return _nameOnly(err);
  }
  return didSettingsLoadFail() ? _nameOnly(err) : withoutSecrets(err, secrets);
};

export const withoutSearches = async (err: unknown): Promise<unknown> =>
  withoutAddresses(await safeToLog(err));
