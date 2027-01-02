import type { ImpersonateRequest, ImpersonateResult } from "../utils/net/impersonate";
import type { CreateCache, UseCache } from "../utils/cache/cache";
import type { SettingValue } from "../utils/settings/plugin-settings";
import type { ThreatLevel } from "../utils/security/sentinel";
import type { EngineConfig, EngineContext, SearchImage, TimeFilter } from "./search";
import {
  type ScoredResult,
  type SearchResult,
  SlotPanelPosition,
} from "../../shared/search-types";
import type { FieldOptionsResult } from "../../shared/settings/field-options";
import type { ProxyScoreboard } from "../utils/net/proxy-scoreboard";
import type { SettingField } from "../../shared/settings/setting-field";
import type { ApiDoc } from "../../shared/api-doc";
import type {
  ExtensionMeta as WireExtensionMeta,
  PluginType,
  SearchBarAction as WireSearchBarAction,
} from "../../shared/extension-meta";

export type TranslationVars = string | number | boolean;
export type TranslationRecord = {
  [key: string]: TranslationVars | TranslationRecord;
};
export type FindText = (
  bank: unknown,
  keys: string[],
) => TranslationVars | undefined;

export interface Translate {
  (
    key: string,
    vars?: Record<string, TranslationVars> | TranslationVars[],
    locale?: string,
  ): string;
  defaultLocale: string;
  translations: TranslationRecord;
  find?: FindText;
}
export const TranslateFunction: Translate = Object.assign(
  function (
    key: string,
    _vars?: Record<string, TranslationVars> | TranslationVars[],
    _locale?: string,
  ): string {
    return key;
  },
  {
    defaultLocale: "",
    translations: {} as TranslationRecord,
  },
);

export enum ExtensionStoreType {
  Plugin = "plugin",
  Theme = "theme",
  Engine = "engine",
  Transport = "transport",
  Autocomplete = "autocomplete",
  Shortcut = "shortcut",
  Favicon = "favicon",
}

export type GetFieldOptions = (
  key: string,
  values: Record<string, SettingValue>,
  signal?: AbortSignal,
) => Promise<FieldOptionsResult> | FieldOptionsResult;

export interface PluginManifest {
  id: string;
  name: string;
  description?: string;
  settingsSchema?: SettingField[];
  configure?(settings: Record<string, SettingValue>): void;
  getFieldOptions?: GetFieldOptions;
}

export type ExtensionMeta = WireExtensionMeta<
  ExtensionStoreType | "command" | "interceptor",
  SettingValue
>;

export interface PluginContext {
  id: string;
  pluginId: string;
  apiBase: string;
  routeUrl: (path?: string) => string;
  dir: string;
  template: string;
  readFile: (filename: string) => Promise<string>;
  signProxyUrl: (url: string) => string;
  signFaviconUrl: (url: string) => string;
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
  searchTypes?: () => Promise<string[]>;
  /** @deprecated Use `useCache` (async, namespaced, Valkey-backed when enabled). */
  createCache: CreateCache;
  useCache: UseCache;
  proxies?: ProxyScoreboard;
}

export const ENGINE_CHALLENGE = {
  ANUBIS: "anubis",
} as const;

export type EngineChallenge = (typeof ENGINE_CHALLENGE)[keyof typeof ENGINE_CHALLENGE];

export interface SearchEngine {
  name: string;
  bangShortcut?: string;
  needsAppRestart?: boolean;
  challenges?: readonly EngineChallenge[];
  settingsSchema?: SettingField[];
  pluginManifest?: PluginManifest;
  configure?(settings: Record<string, SettingValue>): void;
  getFieldOptions?: GetFieldOptions;
  routes?: PluginRoute[];
  executeSearch(
    query: string,
    page?: number,
    timeFilter?: TimeFilter,
    context?: EngineContext,
  ): Promise<SearchResult[]>;
  t?: Translate;
}

export interface AutocompleteContext {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  lang?: string;
  userAgent?: () => string;
  /** @deprecated Use `useCache` (async, namespaced, Valkey-backed when enabled). */
  createCache: CreateCache;
  useCache: UseCache;
}

export interface RichSuggestion {
  description?: string;
  thumbnail?: string;
  type?: string;
}

export type AutocompleteSuggestion =
  | string
  | { text: string; rich?: RichSuggestion };

export interface AutocompleteProvider {
  name: string;
  needsAppRestart?: boolean;
  settingsSchema?: SettingField[];
  configure?(settings: Record<string, SettingValue>): void;
  getFieldOptions?: GetFieldOptions;
  getSuggestions(
    query: string,
    context?: AutocompleteContext,
  ): Promise<AutocompleteSuggestion[]>;
}

export type FaviconResult =
  | { url: string }
  | { data: Uint8Array; contentType: string }
  | null;

export interface FaviconContext {
  fetch: (url: string, init?: RequestInit) => Promise<Response>;
  userAgent: string;
  size: number;
  useCache: UseCache;
}

export interface FaviconProvider {
  name: string;
  description?: string;
  needsAppRestart?: boolean;
  settingsSchema?: SettingField[];
  configure?(settings: Record<string, SettingValue>): void;
  getFieldOptions?: GetFieldOptions;
  getFavicon(host: string, context: FaviconContext): Promise<FaviconResult>;
}

export const SLOT_POSITION_SETTING_KEY = "slotPosition";
export const OUTGOING_TRANSPORT_SETTING_KEY = "outgoingTransport";
export const SEARCH_TYPE_OVERRIDE_SETTING_KEY = "searchTypeOverride";
export const SLOT_SEARCH_TYPES_KEY = "slotSearchTypes";

export type HomeCards = boolean | (() => boolean | Promise<boolean>);

export interface SlotPluginContext {
  clientIp?: string;
  results?: ScoredResult[];
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
  signProxyUrl?: (url: string) => string;
  signFaviconUrl?: (url: string) => string;
  /** @deprecated Use `useCache` (async, namespaced, Valkey-backed when enabled). */
  createCache: CreateCache;
  useCache: UseCache;
  locale?: string;
  nojs?: boolean;
  authenticated: boolean;
}

export interface SlotPlugin {
  id?: string;
  name: string;
  description: string;
  position: SlotPanelPosition;
  slotPositions?: SlotPanelPosition[];
  searchTypes?: string[];
  settingsId?: string;
  isClientExposed?: boolean;
  needsAppRestart?: boolean;
  priority?: number;
  trigger: (query: string) => boolean | Promise<boolean>;
  waitForResults?: boolean;
  supportsNojs?: boolean;
  gridSize?: 1 | 2 | 3 | 4;
  timeoutMs?: number;
  homeCards?: HomeCards;
  execute(
    query: string,
    context?: SlotPluginContext,
  ): Promise<{ title?: string; html: string }>;
  settingsSchema?: SettingField[];
  configure?(settings: Record<string, SettingValue>): void;
  getFieldOptions?: GetFieldOptions;
  init?(context: PluginContext): void | Promise<void>;
  t?: Translate;
  pluginManifest?: PluginManifest;
}

export interface CommandResult {
  title: string;
  html: string;
  results?: (SearchResult & { favicon?: string })[];
  totalPages?: number;
  action?: string;
  searchType?: string;
}

export interface CommandContext {
  clientIp?: string;
  page?: number;
  searchType?: string;
  signProxyUrl?: (url: string) => string;
  nojs?: boolean;
  engines?: EngineConfig;
  bangs?: EngineConfig;
  locale?: string;
  authenticated: boolean;
}

export interface ImageQueryContext {
  text: string;
  lang?: string;
  signal?: AbortSignal;
}

export interface BangCommand {
  name: string;
  description: string;
  trigger: string;
  aliases?: string[];
  naturalLanguagePhrases?: string[];
  isClientExposed?: boolean;
  needsAppRestart?: boolean;
  settingsSchema?: SettingField[];
  configure?(settings: Record<string, SettingValue>): void;
  getFieldOptions?: GetFieldOptions;
  isConfigured?(): Promise<boolean>;
  hideWhenUnconfigured?: boolean;
  pluginManifest?: PluginManifest;
  supportsNojs?: boolean;
  respectRateLimiting?: boolean;
  searchType?: string;
  init?(context: PluginContext): void | Promise<void>;
  execute(args: string, context?: CommandContext): Promise<CommandResult>;
  homeCards?: HomeCards;
  describesImages?(): boolean | Promise<boolean>;
  imageQuery?(image: SearchImage, context: ImageQueryContext): Promise<string | null>;
  t?: Translate;
}

export interface SearchResultTabContext {
  clientIp?: string;
  authenticated: boolean;
}

export interface SearchResultTab {
  id?: string;
  name: string;
  icon?: string;
  engineType?: string;
  isClientExposed?: boolean;
  needsAppRestart?: boolean;
  settingsId?: string;
  executeSearch?(
    query: string,
    page?: number,
    context?: SearchResultTabContext,
  ): Promise<{ results: SearchResult[]; totalPages?: number }>;
  settingsSchema?: SettingField[];
  configure?(settings: Record<string, SettingValue>): void;
  getFieldOptions?: GetFieldOptions;
  init?(context: PluginContext): void | Promise<void>;
  t?: Translate;
}

export interface PartlessExtension {
  name: string;
  description: string;
  settingsId: string;
  settingsSchema: SettingField[];
  pluginType: PluginType;
  isClientExposed?: boolean;
  needsAppRestart?: boolean;
  configure?(settings: Record<string, SettingValue>): void;
  getFieldOptions?: GetFieldOptions;
  init?(context: PluginContext): void | Promise<void>;
}

export interface SettingsLogin {
  cardId: () => string;
  url(request: Request, callbackUrl: string): Promise<string | Response | null>;
  check(request: Request, callbackUrl: string): Promise<boolean | Response>;
}

export interface MiddlewareResult {
  redirect: string;
}

export interface RequestMiddleware {
  id?: string;
  name: string;
  settingsId?: string;
  isClientExposed?: boolean;
  needsAppRestart?: boolean;
  settingsSchema?: SettingField[];
  configure?(settings: Record<string, SettingValue>): void;
  getFieldOptions?: GetFieldOptions;
  init?(context: PluginContext): void | Promise<void>;
  login?: SettingsLogin;
  handle(
    req: Request,
    context?: { route?: string },
  ): Response | Promise<Response | MiddlewareResult | null>;
  t?: Translate;
}

export type { SearchBarActionType } from "../../shared/extension-meta";

export interface SearchBarAction extends WireSearchBarAction {
  isClientExposed?: boolean;
  t?: Translate;
}

export type PluginRouteMethod = "get" | "post" | "put" | "delete" | "patch";

export interface PluginRouteContext {
  authenticated: boolean;
}

export interface RouteVisitor {
  clientIp?: string;
  locale: string;
}

export interface PluginRoute {
  method: PluginRouteMethod;
  path: string;
  handler: (
    req: Request,
    context: PluginRouteContext,
    visit?: () => Promise<RouteVisitor>,
  ) => Response | Promise<Response>;
  rateLimit?: boolean;
  auth?: boolean;
  doc?: ApiDoc;
  t?: Translate;
}

export type TransportBody = string | Uint8Array<ArrayBuffer>;

export interface TransportMatch {
  urlMatch?: string;
  domMatch?: string;
  failUrlMatch?: string;
}

export interface TransportFetchOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: TransportBody;
  redirect?: RequestRedirect;
  allowlistHop?: boolean;
  match?: TransportMatch;
  signal?: AbortSignal;
}

export type ProxyAwareFetch = (
  url: string,
  init?: RequestInit,
) => Promise<Response>;

export type TransportImpersonate = (
  request: Omit<ImpersonateRequest, "egressKey"> & { egressKey?: string },
) => Promise<ImpersonateResult>;

export interface TransportContext {
  proxyUrl?: string;
  egressKey?: string;
  engineId?: string;
  sessionKey?: string;
  fetch: ProxyAwareFetch;
  impersonate?: TransportImpersonate;
  useCache: UseCache;
}

export interface TransportWsSocket {
  send(data: string): void;
  close(code?: number, reason?: string): void;
}

export interface TransportWsHandlers {
  onUpgrade?(passwordPath: string): boolean;
  onOpen(ws: TransportWsSocket): void;
  onMessage(ws: TransportWsSocket, msg: string): void;
  onClose(ws: TransportWsSocket): void;
}

export interface Transport {
  name: string;
  displayName?: string;
  description?: string;
  timeoutMs?: number;
  needsAppRestart?: boolean;
  handlesChallenges?: boolean;
  usesContextProxy?: boolean;
  settingsSchema?: SettingField[];
  pluginManifest?: PluginManifest;
  configure?(settings: Record<string, SettingValue>): void;
  getFieldOptions?: GetFieldOptions;
  available(): boolean | Promise<boolean>;
  fetch(
    url: string,
    options: TransportFetchOptions,
    context: TransportContext,
  ): Promise<Response>;
  endSession?(sessionKey: string): void | Promise<void>;
  wsHandler?: TransportWsHandlers;
}

export interface InterceptorOverrides {
  searchType?: string;
  lang?: string;
  timeFilter?: string;
}

export interface InterceptorResult {
  query: string;
  overrides?: InterceptorOverrides;
}

export interface QueryInterceptorContext {
  fetch?: (url: string, init?: RequestInit) => Promise<Response>;
  /** @deprecated Use `useCache` (async, namespaced, Valkey-backed when enabled). */
  createCache: CreateCache;
  useCache: UseCache;
  lang?: string;
}

export interface EngineRunReport {
  engine: string;
  engineId?: string;
  searchType: string;
  page: number;
  time: number;
  resultCount: number;
  status: ThreatLevel;
  errorReason?: string;
  httpStatus?: number;
  cached: boolean;
  at: number;
}

export interface QueryInterceptor {
  name: string;
  description: string;
  settingsId?: string;
  isClientExposed?: boolean;
  needsAppRestart?: boolean;
  settingsSchema?: SettingField[];
  priority?: number;
  configure?(settings: Record<string, SettingValue>): void;
  getFieldOptions?: GetFieldOptions;
  init?(context: PluginContext): void | Promise<void>;
  intercept(
    query: string,
    context?: QueryInterceptorContext,
  ): Promise<InterceptorResult>;
  observe?(report: EngineRunReport): void | Promise<void>;
  t?: Translate;
  pluginManifest?: PluginManifest;
}

export interface UovadipasquaSearchQueryTrigger {
  type: "search-query";
  pattern: string;
  chance?: number;
}

export type UovadipasquaTrigger = UovadipasquaSearchQueryTrigger;

export interface UovadipasquaClientStorageBinding {
  extensionId: string;
  styleUrl?: string;
  localStorageKey?: string;
  apiBase?: string;
}

export interface Uovadipasqua {
  id?: string;
  triggers: UovadipasquaTrigger[];
  waitForResults?: boolean;
  repeatOnQuery?: boolean;
  clientStorage?: {
    localStorageKey: string;
  };
  proxyImages?: Record<string, string>;
  routes?: PluginRoute[];
}
export interface UovadipasquaMatch {
  id: string;
  scriptUrl: string;
  styleUrl?: string;
  waitForResults: boolean;
  repeatOnQuery?: boolean;
  assets?: Record<string, string>;
  apiBase?: string;
}
