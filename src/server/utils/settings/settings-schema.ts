import {
  DEFAULT_ENGINE_ORIGIN_DISPLAY,
  ENGINE_ORIGIN_DISPLAY_VALUES,
} from "../../../shared/engines/engine-origins";
import {
  DEFAULT_FAVICON_SHAPE,
  FAVICON_SHAPE_VALUES,
} from "../../../shared/favicon-shapes";
import {
  BROWSER_LANGUAGE,
  INSTANCE_LANGUAGE_VALUES,
} from "../../../shared/settings/instance-language";
import {
  DEFAULT_RESULT_COMPRESSION,
  RESULT_COMPRESSION_VALUES,
} from "../../../shared/result-compression";
import { asBoolean, asString, type SettingValue } from "./plugin-settings";

type SettingKind = "string" | "boolean" | "number" | "lines";

interface SettingDef {
  kind: SettingKind;
  default: string | boolean;
  values?: readonly string[];
  min?: number;
  max?: number;
}

export const SETTINGS_SCHEMA = {
  proxyEnabled:                 { kind: "boolean", default: false },
  proxyStoreEnabled:            { kind: "boolean", default: false },
  proxyUrls:                    { kind: "lines",   default: "" },
  proxyCooldownMinutes:         { kind: "number",  default: "10", min: 0, max: 1440 },
  proxyCooldownTriggers:        { kind: "lines",   default: "rate_limited\ncaptcha\nblocked\nconnect" },
  proxyHostGroups:              { kind: "lines",   default: "" },
  imageProxyAllowLocal:         { kind: "boolean", default: false },
  imageProxyAllowList:          { kind: "lines",   default: "" },
  imageProxyJpegXl:             { kind: "boolean", default: true },
  blockClientLeaks:             { kind: "boolean", default: false },
  privacyPolicy:                { kind: "string",  default: "" },
  rateLimitEnabled:             { kind: "boolean", default: false },
  rateLimitBurstWindow:         { kind: "number",  default: "60" },
  rateLimitBurstMax:            { kind: "number",  default: "30" },
  rateLimitLongWindow:          { kind: "number",  default: "3600" },
  rateLimitLongMax:             { kind: "number",  default: "200" },
  rateLimitSuggestEnabled:      { kind: "boolean", default: false },
  rateLimitSuggestBurstWindow:  { kind: "number",  default: "60" },
  rateLimitSuggestBurstMax:     { kind: "number",  default: "30" },
  rateLimitSuggestLongWindow:   { kind: "number",  default: "3600" },
  rateLimitSuggestLongMax:      { kind: "number",  default: "200" },
  requestBodyMaxKb:             { kind: "number",  default: "0" },
  acDebounceMs:                 { kind: "number",  default: "150" },
  languagesEnabled:             { kind: "boolean", default: false },
  languages:                    { kind: "lines",   default: "" },
  streamingEnabled:             { kind: "boolean", default: true },
  infiniteScrollEnabled:        { kind: "boolean", default: false },
  streamingAutoRetry:           { kind: "boolean", default: true },
  streamingMaxRetries:          { kind: "number",  default: "2" },
  streamingDisabledTypes:       { kind: "lines",   default: "" },
  streamingPanelsMaxWaitMs:     { kind: "number",  default: "4000", min: 0, max: 60000 },
  resultCompression:            { kind: "string",  default: DEFAULT_RESULT_COMPRESSION, values: RESULT_COMPRESSION_VALUES },
  postMethodEnabled:            { kind: "boolean", default: false },
  defaultTheme:                 { kind: "string",  default: "system" },
  domainBlockEnabled:           { kind: "boolean", default: false },
  domainBlockList:              { kind: "lines",   default: "" },
  domainBlockUiEnabled:         { kind: "boolean", default: false },
  domainReplaceEnabled:         { kind: "boolean", default: false },
  domainReplaceList:            { kind: "lines",   default: "" },
  domainReplaceUiEnabled:       { kind: "boolean", default: false },
  domainScoreEnabled:           { kind: "boolean", default: false },
  domainScoreList:              { kind: "lines",   default: "" },
  domainScoreUiEnabled:         { kind: "boolean", default: false },
  customCss:                    { kind: "string",  default: "" },
  apiKeySearchEnabled:          { kind: "boolean", default: false },
  apiKeySuggestEnabled:         { kind: "boolean", default: false },
  apiPlaygroundEnabled:         { kind: "boolean", default: false },
  honeypotEnabled:              { kind: "boolean", default: true },
  honeypotCssCheck:             { kind: "boolean", default: true },
  honeypotBanDuration:          { kind: "string",  default: "72" },
  nojsEnabled:                  { kind: "boolean", default: false },
  nojsCssCheck:                 { kind: "boolean", default: false },
  degoogIndexerEnabled:         { kind: "boolean", default: false },
  degoogIndexerPublicExport:    { kind: "boolean", default: false },
  degoogIndexerMaxPerSearch:    { kind: "number",  default: "30" },
  degoogIndexerMaxUrls:         { kind: "number",  default: "0" },
  degoogIndexerMaxHits:         { kind: "number",  default: "0" },
  degoogIndexerMaxAgeDays:      { kind: "number",  default: "0" },
  degoogIndexerPruneEnabled:    { kind: "boolean", default: true },
  degoogIndexerFuzzyEnabled:       { kind: "boolean", default: true },
  degoogIndexerFuzzyMinTermRatio:  { kind: "number",  default: "0.5" },
  degoogIndexerQueryLimit:         { kind: "number",  default: "100" },
  degoogIndexerSearchWorkers:      { kind: "number",  default: "4" },
  degoogIndexerCompressed:         { kind: "boolean", default: true },
  degoogIndexerRankingWindow:      { kind: "number",  default: "20" },
  degoogIndexerDomainAllowlist: { kind: "lines",   default: "" },
  degoogIndexerDomainBlocklist: { kind: "lines",   default: "" },
  degoogIndexerWordBlocklist:   { kind: "lines",   default: "" },
  degoogFaviconStoreEnabled:    { kind: "boolean", default: true },
  degoogFaviconStoreMaxAgeDays: { kind: "number",  default: "30", min: 1, max: 3650 },
  searxCompatEnabled:           { kind: "boolean", default: false },
  searxApiEnabled:              { kind: "boolean", default: false },
  fourgetCompatEnabled:         { kind: "boolean", default: false },
  engineOriginDisplay:          { kind: "string",  default: DEFAULT_ENGINE_ORIGIN_DISPLAY, values: ENGINE_ORIGIN_DISPLAY_VALUES },
  faviconShape:                 { kind: "string",  default: DEFAULT_FAVICON_SHAPE, values: FAVICON_SHAPE_VALUES },
  logosEnabled:                 { kind: "boolean", default: true },
  instanceLanguage:             { kind: "string",  default: BROWSER_LANGUAGE, values: INSTANCE_LANGUAGE_VALUES },
} satisfies Record<string, SettingDef>;

export type SettingKey = keyof typeof SETTINGS_SCHEMA;

type BooleanSettingKey = {
  [K in SettingKey]: (typeof SETTINGS_SCHEMA)[K]["kind"] extends "boolean" ? K : never;
}[SettingKey];

type NumberSettingKey = {
  [K in SettingKey]: (typeof SETTINGS_SCHEMA)[K]["kind"] extends "number" ? K : never;
}[SettingKey];

interface NumberSettingBounds {
  fallback?: number;
  min?: number;
  max?: number;
  fallbackBelowMin?: boolean;
}

export const booleanSetting = (key: BooleanSettingKey, raw: SettingValue | undefined): boolean =>
  raw === undefined || raw === "" ? Boolean(SETTINGS_SCHEMA[key].default) : asBoolean(raw);

export const numberSetting = (
  key: NumberSettingKey,
  raw: SettingValue | undefined,
  bounds: NumberSettingBounds = {},
): number => {
  const def: SettingDef = SETTINGS_SCHEMA[key];
  const fallback = bounds.fallback ?? Number(def.default);
  const min = bounds.min ?? def.min ?? -Infinity;
  const max = bounds.max ?? def.max ?? Infinity;
  const n = parseInt(asString(raw).trim(), 10);
  if (!Number.isFinite(n)) return fallback;
  if (n < min && bounds.fallbackBelowMin) return fallback;
  return Math.min(max, Math.max(min, n));
};

export const coerceSetting = (def: SettingDef, raw: string): string | boolean => {
  switch (def.kind) {
    case "boolean": return raw === "true";
    case "number": {
      if (raw.trim() === "") return String(def.default);
      const n = Number(raw);
      if (!Number.isFinite(n)) return String(def.default);
      const low = def.min ?? -Infinity;
      const high = def.max ?? Infinity;
      return String(Math.min(high, Math.max(low, Math.trunc(n))));
    }
    default:
      if (def.values && !def.values.includes(raw)) return String(def.default);
      return raw;
  }
};
