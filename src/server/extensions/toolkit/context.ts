import { join } from "path";
import type { SettingField } from "../../../shared/settings/setting-field";
import { ago } from "../../../shared/utils/ago";
import type { Translate } from "../../types/extension";
import { useCache } from "../../utils/cache/cache";
import { buildPluginContext } from "../../utils/extension-support/plugin-assets";
import {
  asBoolean,
  asString,
  getSettings,
  mergeDefaults,
  type SettingValue,
} from "../../utils/settings/plugin-settings";
import { toolkitFetch } from "./fetch";
import { ignoresProxy } from "./ignore-proxy";
import { toolkitFile, toolkitRoutes } from "./route-address";
import { keepSecrets } from "./secrets";
import type {
  ToolkitCache,
  ToolkitContext,
  ToolkitFetch,
  ToolkitSetting,
} from "./types";

interface ContextSource {
  folder: string;
  dir: string;
  t: Translate;
  schema: SettingField[];
  settingsId: string;
}

export type Given<T extends object> = T & { locale?: string };

const _asNumber = (value: SettingValue | undefined): number | undefined => {
  const text = asString(value).trim();
  const number = Number(text);
  return text && Number.isFinite(number) ? number : undefined;
};

const _inRange = (
  value: SettingValue | undefined,
  { default: usual, min, max }: SettingField,
): number | undefined => {
  const number = _asNumber(value) ?? _asNumber(usual);
  if (number === undefined) return undefined;
  return Math.max(
    _asNumber(min) ?? -Infinity,
    Math.min(_asNumber(max) ?? Infinity, number),
  );
};

const _asList = (value: SettingValue | undefined): string[] => {
  if (Array.isArray(value)) return value;
  const text = asString(value);
  return text ? [text] : [];
};

const _typed = (
  field: SettingField,
  value: SettingValue | undefined,
): ToolkitSetting => {
  switch (field.type) {
    case "toggle":
      return asBoolean(value);
    case "number":
    case "range":
      return _inRange(value, field);
    case "multiselect":
    case "urllist":
      return _asList(value);
    default:
      return asString(value);
  }
};

const _typeSettings = (
  schema: SettingField[],
  stored: Record<string, SettingValue>,
): Record<string, ToolkitSetting> =>
  Object.fromEntries(
    schema.map((field) => [field.key, _typed(field, stored[field.key])]),
  );

export const cachePrefix = (folder: string): string => `toolkit:${folder}:`;

const _ownCache =
  (folder: string): ToolkitCache =>
  (namespace, ttlMs, { shared = false } = {}) =>
    useCache(shared ? namespace : `${cachePrefix(folder)}${namespace}`, ttlMs);

const _ownFetch =
  (settingsId: string, schema: SettingField[]): ToolkitFetch =>
  async (url, { proxy = true, ...options } = {}) =>
    toolkitFetch(url, {
      ...options,
      proxy: proxy && !(await ignoresProxy(settingsId, schema)),
    });

export const buildContext = async <T extends object>(
  { folder, dir, t, schema, settingsId }: ContextSource,
  given: Given<T>,
): Promise<ToolkitContext & T> => {
  const {
    createCache: _createCache,
    template: _template,
    ...core
  } = buildPluginContext(folder, dir);
  const apiBase = toolkitRoutes(folder);
  const stored = mergeDefaults(await getSettings(settingsId), schema);
  const ctx = {
    ...core,
    ...given,
    apiBase,
    routeUrl: (path = "") => `${apiBase}/${path.replace(/^\/+/, "")}`,
    file: (name) => toolkitFile(folder, name),
    fetch: _ownFetch(settingsId, schema),
    useCache: _ownCache(folder),
    readFile: (name) => Bun.file(join(dir, name)).text(),
    settings: _typeSettings(schema, stored),
    ago: (date) => ago(date, given.locale),
    t: (key, vars) => String(t(key, vars, given.locale)),
  } satisfies ToolkitContext & T;
  keepSecrets(ctx, schema, stored);
  return ctx;
};
