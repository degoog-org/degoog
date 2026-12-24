import type { AppState } from "./types/state";
import type { ImageFilter } from "../shared/image-filter";
import { MAX_PAGE } from "./constants";

export const defaultImageFilter = (): ImageFilter => ({});

export const state: AppState = {
  currentQuery: "",
  currentType: "web",
  currentPage: 1,
  restoreInfinitePage: 1,
  lastPage: null,
  currentResults: [],
  currentData: null,
  currentDataSeq: 0,
  currentRelatedSearches: [],
  imagePage: 1,
  imageLastPage: 10,
  currentTimeFilter: "any",
  customDateFrom: "",
  customDateTo: "",
  currentLanguage: "",
  currentRegion: "",
  mediaLoading: false,
  currentBangQuery: "",
  openInNewTab: false,
  displayEnginePerformance: true,
  displaySearchSuggestions: true,
  postMethodEnabled: false,
  inlineGifPlayback: true,
  stickySidebar: false,
  hideUrlParams: false,
  showResultDates: true,
  hideJunkResults: false,
  junkShownSeq: null,
  isInitialLoad: false,
  imageFilter: defaultImageFilter(),
  searchSeq: 0,
  settledSeq: 0,
};

export const beginSearch = (): number => ++state.searchSeq;

export const settleSearch = (seq: number): boolean => {
  if (seq !== state.searchSeq || state.settledSeq === seq) return false;
  state.settledSeq = seq;
  return true;
};

export const isCurrentSearch = (seq: number): boolean => seq === state.searchSeq;

export const takeRestoreInfinitePage = (): number => {
  const page = state.restoreInfinitePage;
  state.restoreInfinitePage = 1;
  return page;
};

export function resetPaging(page: number): void {
  state.currentPage = page;
  state.lastPage = null;
  state.imagePage = page;
  state.imageLastPage = MAX_PAGE;
}
