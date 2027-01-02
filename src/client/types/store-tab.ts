import type { RepoInfo, StoreItem, StoreItemType } from "../../shared/store";

export type { RepoInfo, StoreItem, StoreItemType } from "../../shared/store";

export type StoreView = "browse" | "installed" | "repos";

export type StoreKind = "all" | StoreItemType;

export type StoreStatus =
  | "all"
  | "installed"
  | "available"
  | "updates"
  | "orphaned";

export type StoreBusy =
  | "installing"
  | "updating"
  | "deleting"
  | "waiting";

export type StoreVerb = "install" | "update" | "delete";

export interface StoreFailure {
  verb: StoreVerb;
  message: string;
}

export interface RepoNote {
  ok: boolean;
  text: string;
  showInstalled?: boolean;
}

export interface StoreLightbox {
  urls: string[];
  index: number;
  name: string;
}

export interface StoreState {
  repos: RepoInfo[];
  globalBeta: boolean;
  items: StoreItem[];
  behind: Record<string, number>;
  behindRun: number;
  behindSettled: Set<string>;
  restartReasons: string[];
  view: StoreView;
  q: string;
  kind: StoreKind;
  sub: string;
  status: StoreStatus;
  repoSel: string[];
  repoPopOpen: boolean;
  repoPopQ: string;
  filtersOpen: boolean;
  updatesOpen: boolean;
  updatesShowAll: boolean;
  updatingAll: boolean;
  busy: Map<string, StoreBusy>;
  failed: Map<string, StoreFailure>;
  justInstalled: Map<string, number>;
  repoBusy: Set<string>;
  repoNotes: Map<string, RepoNote>;
  refreshingAll: boolean;
  expanded: string;
  descOpen: Set<string>;
  descClamped: Set<string>;
  restarting: boolean;
  adding: boolean;
  addDraft: string;
  addError: string;
  repoCols: number;
  lightbox: StoreLightbox | null;
}

export interface StoreActions {
  setView: (view: StoreView, focus?: boolean) => void;
  toggleUpdates: () => void;
  showAllUpdates: () => void;
  updateAll: () => void;
  update: (item: StoreItem) => void;
  install: (item: StoreItem) => void;
  delete: (item: StoreItem) => void;
  restart: () => void;
  refreshRepo: (url: string) => void;
  retryFailed: () => void;
  refreshBehind: () => void;
  refreshAll: () => void;
  setRepoBeta: (url: string, beta: boolean) => void;
  manageRepo: (url: string) => void;
  toggleRepo: (url: string) => void;
  browseRepo: (url: string) => void;
  showRepoInstalled: (url: string) => void;
  removeRepo: (url: string) => void;
  addRepo: () => void;
  setAddDraft: (value: string) => void;
  setQuery: (value: string) => void;
  clearQuery: () => void;
  setKind: (kind: StoreKind, focus?: boolean) => void;
  setStatus: (status: StoreStatus) => void;
  setSub: (sub: string) => void;
  toggleRepoPop: () => void;
  setRepoPopQuery: (value: string) => void;
  toggleRepoSel: (url: string, on: boolean) => void;
  clearRepoSel: () => void;
  toggleFilters: () => void;
  clearFilters: () => void;
  toggleDesc: (item: StoreItem) => void;
  openLightbox: (item: StoreItem) => void;
  stepLightbox: (delta: number) => void;
  closeLightbox: () => void;
}

export interface StoreContext {
  state: StoreState;
  getToken: () => string | null;
  render: () => void;
  reload: () => Promise<void>;
  focus: (selector: string) => void;
  scrollToViews: () => void;
  showRestartNotice: () => void;
}
