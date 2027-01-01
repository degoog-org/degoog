import type {
  SearchResult,
  ScoredResult,
  SlotPanelPosition,
} from "../../../shared/search-types";
import type { Moment } from "../../../shared/utils/ago";
import type { SettingField } from "../../../shared/settings/setting-field";
import type { AsyncTtlCache } from "../../utils/cache/cache";
import type { SettingValue } from "../../utils/settings/plugin-settings";
import type { EngineConfig } from "../../types/search";
import type {
  BangCommand,
  CommandResult,
  GetFieldOptions,
  InterceptorResult,
  PluginContext,
  PluginRoute,
  QueryInterceptor,
  SearchResultTab,
  SlotPlugin,
  TranslationVars,
} from "../../types/extension";

export const HOME_POSITION = "home";
export const HEADER_POSITION = "header";

export type PagePlace = typeof HOME_POSITION | typeof HEADER_POSITION;

export type ToolkitSetting = string | number | boolean | string[] | undefined;

export type ToolkitField = Omit<
  SettingField,
  "default" | "min" | "max" | "step"
> & {
  default?: string | number | boolean;
  min?: string | number;
  max?: string | number;
  step?: string | number;
};

export type ToolkitFetch = (
  url: string,
  init?: RequestInit & { proxy?: boolean; transport?: string },
) => Promise<Response>;

export type ToolkitCache = <T>(
  namespace: string,
  ttlMs: number,
  options?: { shared?: boolean },
) => AsyncTtlCache<T>;

export interface ToolkitContext extends Omit<
  PluginContext,
  "createCache" | "template" | "fetch" | "useCache"
> {
  fetch: ToolkitFetch;
  useCache: ToolkitCache;
  file: (name: string) => string;
  settings: Record<string, ToolkitSetting>;
  ago: (date: Moment) => string;
  t: (key: string, vars?: Record<string, TranslationVars>) => string;
}

export interface Visitor {
  authenticated: boolean;
  clientIp?: string;
  locale?: string;
}

export interface CommandToolkitContext extends ToolkitContext, Visitor {
  page: number;
  searchType?: string;
  engines?: EngineConfig;
  bangs?: EngineConfig;
  nojs: boolean;
}

export interface SlotToolkitContext extends ToolkitContext, Visitor {
  results?: ScoredResult[];
  nojs: boolean;
}

export interface TabToolkitContext extends ToolkitContext, Visitor {
  page: number;
}

export interface InterceptorToolkitContext extends ToolkitContext {
  lang?: string;
}

export interface RouteToolkitContext extends ToolkitContext, Visitor {
  query: Record<string, string>;
}

export interface ToolkitResult extends Partial<Omit<CommandResult, "html">> {
  html?: unknown;
}

type OwnedByExtension =
  | "settingsSchema"
  | "getFieldOptions"
  | "init"
  | "pluginManifest"
  | "t";

export type ToolkitFieldOptions = (
  key: string,
  values: Record<string, SettingValue>,
  signal: AbortSignal | undefined,
  ctx: ToolkitContext,
) => ReturnType<GetFieldOptions>;

interface PartHooks {
  settingsSchema?: ToolkitField[];
  getFieldOptions?: ToolkitFieldOptions;
  init?(ctx: ToolkitContext): void | Promise<void>;
}

export type ToolkitCommand = Partial<
  Omit<BangCommand, "execute" | "trigger" | OwnedByExtension>
> &
  PartHooks & {
    trigger: string;
    wide?: boolean;
    execute(args: string, ctx: CommandToolkitContext): unknown;
  };

type SlotPlace =
  | { position: typeof HOME_POSITION; trigger?: undefined; wide?: boolean }
  | { position: typeof HEADER_POSITION; trigger?: undefined }
  | { position: `${SlotPanelPosition}`; trigger: SlotPlugin["trigger"] };

export type ToolkitSlot = Partial<
  Omit<SlotPlugin, "execute" | "position" | "trigger" | OwnedByExtension>
> &
  PartHooks &
  SlotPlace & {
    execute(query: string, ctx: SlotToolkitContext): unknown;
  };

export type ToolkitTab = Partial<
  Omit<SearchResultTab, "executeSearch" | OwnedByExtension>
> &
  PartHooks & {
    executeSearch?(
      query: string,
      ctx: TabToolkitContext,
    ): Promise<{ results: SearchResult[]; totalPages?: number }>;
  };

export type ToolkitInterceptor = Partial<
  Omit<QueryInterceptor, "intercept" | OwnedByExtension>
> &
  PartHooks & {
    intercept(
      query: string,
      ctx: InterceptorToolkitContext,
    ): Promise<InterceptorResult>;
  };

type SearchButtonClick =
  | { bang?: undefined; url?: undefined }
  | { bang: string; url?: undefined }
  | { url: string; bang?: undefined };

export type ToolkitSearchButton = SearchButtonClick & {
  id: string;
  label?: string;
  icon?: string;
};

export type SearchButtonList = (
  | ToolkitSearchButton
  | false
  | null
  | undefined
  | ""
)[];

export type ToolkitSearchButtons =
  | SearchButtonList
  | ((ctx: ToolkitContext) => SearchButtonList | Promise<SearchButtonList>);

export interface LoginToolkitContext extends ToolkitContext {
  callbackUrl: string;
}

export interface ToolkitSettingsLogin {
  url(
    request: Request,
    ctx: LoginToolkitContext,
  ): string | Response | Promise<string | Response>;
  check(
    request: Request,
    ctx: LoginToolkitContext,
  ): boolean | Response | Promise<boolean | Response>;
}

export type ToolkitRoute = Omit<PluginRoute, "handler" | "t"> & {
  handler(request: Request, ctx: RouteToolkitContext): unknown;
};

export interface ExtensionDefinition {
  id?: string;
  name: string;
  description?: string;
  isClientExposed?: boolean;
  needsAppRestart?: boolean;
  settingsSchema?: ToolkitField[];
  init?(ctx: ToolkitContext): void | Promise<void>;
  configure?(settings: Record<string, SettingValue>): void;
  getFieldOptions?: ToolkitFieldOptions;
  command?: ToolkitCommand;
  slot?: ToolkitSlot;
  tab?: ToolkitTab;
  interceptor?: ToolkitInterceptor;
  searchButtons?: ToolkitSearchButtons;
  settingsLogin?: ToolkitSettingsLogin;
  routes?: ToolkitRoute[];
}
