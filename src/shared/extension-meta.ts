import type { SettingField } from "./settings/setting-field";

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
  requiresNewerVersion?: boolean;
  needsAppRestart?: boolean;
}

export type SearchBarActionType = "navigate" | "bang" | "custom";

export interface SearchBarAction {
  id: string;
  label: string;
  icon?: string;
  type: SearchBarActionType;
  url?: string;
  trigger?: string;
}
