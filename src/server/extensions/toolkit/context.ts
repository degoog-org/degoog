import { join } from "path";
import type { SettingField } from "../../../shared/settings/setting-field";
import type {
  PluginContext,
  TransportFetchOptions,
  Translate,
} from "../../types/extension";
import { useCache, type AsyncTtlCache } from "../../utils/cache/cache";
import { buildPluginContext } from "../../utils/extension-support/plugin-assets";
import { outgoingFetch } from "../../utils/net/outgoing";
import {
  asBoolean,
  asString,
  getSettings,
  mergeDefaults,
  type SettingValue,
} from "../../utils/settings/plugin-settings";
import type { ToolkitContext, ToolkitFetch, ToolkitSetting } from "./types";

const TRANSPORT = "fetch";
const NO_PROXY = { pinnedProxy: null };

interface ContextSource {
  folder: string;
  dir: string;
  t: Translate;
  schema: SettingField[];
  settingsId: string;
}

export type Given<T extends object> = T & { locale?: string };

const _fetch: ToolkitFetch = (url, { proxy = true, ...init } = {}) =>
  outgoingFetch(url, init as TransportFetchOptions, TRANSPORT, proxy ? undefined : NO_PROXY);

const _asNumber = (value: SettingValue | undefined): number | undefined => {
  const text = asString(value).trim();
  const number = Number(text);
  return text && Number.isFinite(number) ? number : undefined;
};

const _asList = (value: SettingValue | undefined): string[] => {
  if (Array.isArray(value)) return value;
  const text = asString(value);
  return text ? [text] : [];
};

const _typed = (type: SettingField["type"], value: SettingValue | undefined): ToolkitSetting => {
  switch (type) {
    case "toggle":
      return asBoolean(value);
    case "number":
    case "range":
      return _asNumber(value);
    case "multiselect":
    case "urllist":
      return _asList(value);
    default:
      return asString(value);
  }
};

const _readSettings = async (
  id: string,
  schema: SettingField[],
): Promise<Record<string, ToolkitSetting>> => {
  const stored = mergeDefaults(await getSettings(id), schema);
  return Object.fromEntries(schema.map(({ key, type }) => [key, _typed(type, stored[key])]));
};

const _ownCache =
  (folder: string): PluginContext["useCache"] =>
  <T>(namespace: string, ttlMs: number): AsyncTtlCache<T> =>
    useCache<T>(`toolkit:${folder}:${namespace}`, ttlMs);

export const buildContext = async <T extends object>(
  { folder, dir, t, schema, settingsId }: ContextSource,
  given: Given<T>,
): Promise<ToolkitContext & T> => {
  const { createCache: _createCache, template: _template, ...core } = buildPluginContext(folder, dir);
  return {
    ...core,
    ...given,
    fetch: _fetch,
    useCache: _ownCache(folder),
    readFile: (name) => Bun.file(join(dir, name)).text(),
    settings: await _readSettings(settingsId, schema),
    t: (key, vars) => String(t(key, vars, given.locale)),
  };
};
