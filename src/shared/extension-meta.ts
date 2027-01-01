import type { SettingField } from "./settings/setting-field";

export type PluginType =
  | "command"
  | "slot"
  | "interceptor"
  | "search-result-tab"
  | "searchBarAction"
  | "login"
  | "route"
  | "page";

export interface ExtensionMeta<
  TType extends string = string,
  TValue = string | string[],
> {
  id: string;
  displayName: string;
  description: string;
  primaryType?: string;
  searchTypes?: string[];
  type: TType;
  pluginType?: PluginType;
  trigger?: string;
  configurable: boolean;
  settingsSchema: SettingField[];
  settings: Record<string, TValue>;
  source?: "builtin" | "plugin";
  compatibilityLayer?: string;
  extensionDocsAvailable?: boolean;
  defaultEnabled?: boolean;
  defaultBangEnabled?: boolean;
  bangShortcut?: string;
  defaultFeedUrls?: string[];
  isClientExposed?: boolean;
  /** @deprecated old extension system */
  usesOldSystem?: boolean;
  requiresNewerVersion?: boolean;
  needsAppRestart?: boolean;
}

export type SearchBarActionType = "navigate" | "bang" | "custom";

export interface SearchBarAction {
  id: string;
  label: string;
  icon?: string;
  iconName?: string;
  type: SearchBarActionType;
  url?: string;
  trigger?: string;
  title?: string;
  extension?: string;
}
