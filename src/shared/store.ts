import type { ShortcutBinding, ShortcutKind } from "./shortcuts";

export interface RepoInfo {
  url: string;
  localPath: string;
  addedAt: string;
  lastFetched: string;
  name: string;
  description: string;
  error: string | null;
  repoImage?: string | null;
  beta?: boolean;
}

export type StoreItemType =
  | "plugin"
  | "theme"
  | "engine"
  | "transport"
  | "autocomplete"
  | "shortcut"
  | "favicon";

export interface StoreItem<TType extends string = StoreItemType> {
  repoUrl: string;
  repoSlug: string;
  repoName: string;
  type: TType;
  path: string;
  name: string;
  description: string;
  version: string;
  author: {
    name: string;
    url?: string;
    avatar?: string;
  } | null;
  screenshots: string[];
  installed: boolean;
  installedVersion?: string;
  updateAvailable?: boolean;
  pluginType?: string;
  engineType?: string;
  engineTypes?: string[];
  shortcutBinding?: ShortcutBinding;
  shortcutKind?: ShortcutKind;
  minDegoogVersion?: string;
  requiresNewerVersion?: boolean;
  orphaned?: boolean;
  untracked?: boolean;
  needsAppRestart?: boolean;
}
