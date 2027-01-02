import type { ExtensionStoreType } from "./extension";
import type { RepoInfo, StoreItem as WireStoreItem } from "../../shared/store";

export type { RepoInfo } from "../../shared/store";

export type StoreItem = WireStoreItem<ExtensionStoreType>;

export interface InstalledItem {
  repoUrl: string;
  type: ExtensionStoreType;
  itemPath: string;
  installedAs: string;
  installedAt: string;
  version: string;
  minDegoogVersion?: string;
  dependencies?: string[];
}

export interface ReposData {
  repos: RepoInfo[];
  installed: InstalledItem[];
}

export interface RepoPackageItem {
  path: string;
  name: string;
  description?: string;
  version?: string;
  type?: string;
  dependencies?: string[];
  minDegoogVersion?: string;
}

export interface RepoPackageJson {
  name?: string;
  description?: string;
  author?: string;
  plugins?: RepoPackageItem[];
  themes?: RepoPackageItem[];
  engines?: RepoPackageItem[];
  transports?: RepoPackageItem[];
  "repo-image"?: string;
  autocomplete?: RepoPackageItem[];
  shortcuts?: RepoPackageItem[];
  favicon?: RepoPackageItem[];
}

export interface AuthorJson {
  name: string;
  url?: string;
  avatar?: string;
}