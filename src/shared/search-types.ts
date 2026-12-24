export interface SearchResult {
  title: string;
  url: string;
  snippet: string;
  source: string;
  thumbnail?: string;
  imageUrl?: string;
  isGif?: boolean;
  duration?: string;
  publishedAt?: string;
}

export const DEGOOG_ENGINE_NAME = "Degoog";

type IndexRelation = "recalled" | "indexing";

export interface ScoredResult extends SearchResult {
  score: number;
  sources: string[];
  insecure?: boolean;
  junk?: boolean;
  idx?: IndexRelation;
  seal?: string;
  favicon?: string;
  visual?: boolean;
}

export const compareScored = (a: ScoredResult, b: ScoredResult): number =>
  Number(!!b.visual) - Number(!!a.visual) || b.score - a.score;

export interface EngineTiming {
  name: string;
  id?: string;
  time: number;
  resultCount: number;
  status?: string;
  errorReason?: string;
  httpStatus?: number;
}

export const engineAnswered = (timing: EngineTiming): boolean =>
  timing.resultCount > 0 && (!timing.status || timing.status === "ok");

type SortableTiming = EngineTiming & { emitting?: unknown };

const _sortGroup = (timing: SortableTiming): number =>
  timing.emitting ? 1 : engineAnswered(timing) ? 0 : 2;

export const compareEngineTimings = (a: SortableTiming, b: SortableTiming): number =>
  _sortGroup(a) - _sortGroup(b) || a.time - b.time;

export enum SlotPanelPosition {
  AboveResults = "above-results",
  BelowResults = "below-results",
  FullWidthAboveResults = "full-width-above-results",
  AboveSidebar = "above-sidebar",
  BelowSidebar = "below-sidebar",
  KnowledgePanel = "knowledge-panel",
  AtAGlance = "at-a-glance",
}

export const GLANCE_CONTAINER_ID = "at-a-glance";

export const SLOT_CONTAINER_IDS: Readonly<Record<string, string>> = {
  [SlotPanelPosition.FullWidthAboveResults]: "slot-full-width-above-results",
  [SlotPanelPosition.AboveResults]: "slot-above-results",
  [SlotPanelPosition.BelowResults]: "slot-below-results",
  [SlotPanelPosition.AboveSidebar]: "slot-above-sidebar",
  [SlotPanelPosition.BelowSidebar]: "slot-below-sidebar",
};

export interface SlotPanel {
  id: string;
  title?: string;
  html: string;
  position: SlotPanelPosition;
  gridSize?: 1 | 2 | 3 | 4;
}

export interface EnginePagination {
  total?: number;
}

export interface SearchResponse {
  results: ScoredResult[];
  query: string;
  totalTime: number;
  type: string;
  engineTimings: EngineTiming[];
  relatedSearches: string[];
  slotPanels?: SlotPanel[];
  totalPages?: number;
  imageQuery?: string;
  imageQueryError?: string;
}

export const DEFAULT_SEARCH_TYPE = "web";
export const IMAGE_SEARCH_TYPE = "images";

export const TAB_TYPE_PREFIX = "tab:";
export const ENGINE_TAB_PREFIX = "engine:";
const TAB_ENGINE_PREFIX = `${TAB_TYPE_PREFIX}${ENGINE_TAB_PREFIX}`;

export const isTabType = (type: string): boolean =>
  type.startsWith(TAB_TYPE_PREFIX);

export const toTabType = (tabId: string): string =>
  `${TAB_TYPE_PREFIX}${tabId}`;

export const stripTabTypePrefix = (type: string): string =>
  isTabType(type) ? type.slice(TAB_TYPE_PREFIX.length) : type;

export const isEngineTabId = (tabId: string): boolean =>
  tabId.startsWith(ENGINE_TAB_PREFIX);

export const toEngineTabId = (engineType: string): string =>
  `${ENGINE_TAB_PREFIX}${engineType}`;

export const stripEngineTabPrefix = (tabId: string): string =>
  isEngineTabId(tabId) ? tabId.slice(ENGINE_TAB_PREFIX.length) : tabId;

export const toEngineTabType = (engineType: string): string =>
  `${TAB_ENGINE_PREFIX}${engineType}`;

export const stripEngineTabType = (type: string): string =>
  type.startsWith(TAB_ENGINE_PREFIX)
    ? type.slice(TAB_ENGINE_PREFIX.length)
    : type;

export const resolveBuiltinSearchType = (type: string): string =>
  type.startsWith(TAB_ENGINE_PREFIX)
    ? stripEngineTabType(type)
    : stripEngineTabPrefix(type);

export const isImageSearchType = (type: string): boolean =>
  resolveBuiltinSearchType(type) === IMAGE_SEARCH_TYPE;

export const parseTypeList = (
  raw: string | string[] | boolean | undefined,
): string[] => {
  const entries = Array.isArray(raw)
    ? raw
    : typeof raw === "string"
      ? raw.split(",")
      : [];
  const seen = new Set<string>();
  for (const entry of entries) {
    const type = String(entry).trim();
    if (type && !isImageSearchType(type)) seen.add(type);
  }
  return [...seen];
};

export const slotRunsOn = (allowed: string[], type: string): boolean => {
  if (isImageSearchType(type)) return false;
  const wanted = resolveBuiltinSearchType(type) || DEFAULT_SEARCH_TYPE;
  return allowed.some(
    (allowedType) => resolveBuiltinSearchType(allowedType) === wanted,
  );
};

export const primaryType = (types: string[]): string =>
  types.length > 0 ? types[0] : DEFAULT_SEARCH_TYPE;
