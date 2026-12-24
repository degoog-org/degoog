import type { ImageFilter } from "../../shared/image-filter";
import type { ScoredResult, SearchResponse } from "../../shared/search-types";

export type EngineRecord = Record<string, boolean>;

export interface AppState {
  currentQuery: string;
  currentType: string;
  currentPage: number;
  restoreInfinitePage: number;
  lastPage: number | null;
  currentResults: ScoredResult[];
  currentData: SearchResponse | null;
  currentDataSeq: number;
  currentRelatedSearches: string[];
  imagePage: number;
  imageLastPage: number;
  currentTimeFilter: string;
  customDateFrom: string;
  customDateTo: string;
  currentLanguage: string;
  currentRegion: string;
  mediaLoading: boolean;
  currentBangQuery: string;
  openInNewTab: boolean;
  displayEnginePerformance: boolean;
  displaySearchSuggestions: boolean;
  postMethodEnabled: boolean;
  inlineGifPlayback: boolean;
  stickySidebar: boolean;
  hideUrlParams: boolean;
  showResultDates: boolean;
  hideJunkResults: boolean;
  junkShownSeq: number | null;
  isInitialLoad: boolean;
  imageFilter: ImageFilter;
  searchSeq: number;
  settledSeq: number;
}
