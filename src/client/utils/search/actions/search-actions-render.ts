import { SkeletonImageGrid } from "../../../animations/skeleton/skeleton-image-grid";
import { SkeletonResults } from "../../../animations/skeleton/skeleton-results";
import { SkeletonSidebar } from "../../../animations/skeleton/skeleton-sidebar";
import { clear, render } from "../../../../shared/ui/tribute/dom";
import { syncResultsClearButton } from "../results-clear-button";
import { NoResults } from "../../../../shared/ui/components/feedback/no-results";
import {
  closeMediaPreview,
  MediaPreviewCloseMode,
  syncMediaPreviewPanel,
} from "../../../modules/media/media";
import {
  renderSidebar,
  renderSidebarSuggestions,
} from "../../../modules/renderer/sidebar/render-sidebar";
import { clearSlotPanels } from "../../../modules/renderer/render-slots";
import { renderResults } from "../../../modules/renderer/render";
import { renderImgEngines } from "../../../modules/filters/image-filters";
import { state } from "../../../state";
import {
  DEFAULT_SEARCH_TYPE,
  GLANCE_CONTAINER_ID,
  isImageSearchType,
  type SearchResponse,
} from "../../../../shared/search-types";
import { abortAcReq, hideAcDropdown } from "../../autocomplete/autocomplete";
import { setActiveTab, showAllTabs } from "../../navigation/navigation";
import { declaredPages, setResultsMeta } from "../search-helpers";
import { infiniteScrollOn } from "../streaming/streaming-config";
import {
  armInfinite,
  teardownInfinite,
} from "../../../modules/renderer/infinite-scroll/infinite-scroll";
import {
  abortGlancePanels,
  abortSlotPanels,
  currentKnowledgePanels,
  streamGlancePanels,
  streamSlotPanels,
} from "../search-utils";
import { imageFilterParams } from "../../../../shared/image-filter";
import { getBase } from "../../net/base-url";
import { fetchSidebarSuggestions } from "../sidebar/sidebar-suggestions";
import {
  currentSearchImage,
  noteImageQuery,
} from "../../../modules/search-image/search-image";
import { keepSearchImage } from "../../../modules/search-image/search-image-store";

const t = window.scopedT("themes/degoog");
const coreT = window.scopedT("core");

type Navigate = (query: string) => void;

let sidebarSuggestionsController: AbortController | null = null;

const abortSidebarSuggestions = (): void => {
  sidebarSuggestionsController?.abort();
  sidebarSuggestionsController = null;
};

export const loadSidebarSuggestions = (
  query: string,
  type: string,
  navigate: Navigate,
): void => {
  abortSidebarSuggestions();
  state.currentRelatedSearches = [];
  if (isImageSearchType(type) || !state.displaySearchSuggestions) return;

  const ac = new AbortController();
  sidebarSuggestionsController = ac;
  void fetchSidebarSuggestions(query, ac.signal).then((terms) => {
    if (sidebarSuggestionsController !== ac || state.currentQuery !== query)
      return;
    state.currentRelatedSearches = terms;
    renderSidebarSuggestions(terms, navigate);
  });
};

export const prepareResultsUi = (query: string, resolvedType: string): void => {
  const isImageType = isImageSearchType(resolvedType);

  state.currentBangQuery = "";
  teardownInfinite();
  showAllTabs();
  setActiveTab(resolvedType);
  closeMediaPreview(MediaPreviewCloseMode.Reset);
  abortAcReq();
  hideAcDropdown(document.getElementById("ac-dropdown-home"));
  hideAcDropdown(document.getElementById("ac-dropdown-results"));
  (document.activeElement as HTMLElement | null)?.blur();

  const resultsInput = document.getElementById(
    "results-search-input",
  ) as HTMLInputElement | null;
  if (resultsInput) {
    resultsInput.value = query;
    resultsInput.defaultValue = query;
  }
  syncResultsClearButton(query);
  const layout = document.getElementById("results-layout");
  if (isImageType) {
    layout?.classList.add("media-mode");
  } else {
    layout?.classList.remove("media-mode");
  }
  syncMediaPreviewPanel(isImageType);
  const resultsMeta = document.getElementById("results-meta");
  if (resultsMeta) resultsMeta.textContent = t("search-templates.status.searching");
  clearSlotPanels();
  if (isImageType) {
    abortGlancePanels();
    abortSlotPanels();
  } else {
    void streamSlotPanels(query);
    void streamGlancePanels(query);
  }
  const glanceEl = document.getElementById(GLANCE_CONTAINER_ID);
  if (glanceEl) clear(glanceEl);
  const resultsList = document.getElementById("results-list");
  if (resultsList) {
    render(isImageType ? SkeletonImageGrid() : SkeletonResults(), resultsList);
  }
  const pagination = document.getElementById("pagination");
  if (pagination) clear(pagination);
  const sidebar = document.getElementById("results-sidebar");
  if (sidebar) {
    if (isImageType) clear(sidebar);
    else render(SkeletonSidebar(), sidebar);
  }
  document.title = `${query || (currentSearchImage() ? coreT("search-image.title") : "")} - degoog`;
};

export const showSearchFailure = (message: string): void => {
  abortSidebarSuggestions();
  state.currentRelatedSearches = [];
  abortSlotPanels();
  abortGlancePanels();
  clearSlotPanels();
  const resultsMeta = document.getElementById("results-meta");
  if (resultsMeta) resultsMeta.textContent = "";
  const glanceEl = document.getElementById(GLANCE_CONTAINER_ID);
  if (glanceEl) clear(glanceEl);
  const sidebar = document.getElementById("results-sidebar");
  if (sidebar) clear(sidebar);
  const resultsList = document.getElementById("results-list");
  if (resultsList) render(NoResults({ children: message }), resultsList);
};

export const searchFailureMessage = (status?: number): string =>
  status === 429
    ? t("search-templates.rate-limited")
    : t("search-templates.search-failed");

export const pushSearchHistory = (
  query: string,
  resolvedType: string,
  resolvedPage: number,
  isInit: boolean,
): void => {
  const isImageType = isImageSearchType(resolvedType);
  const image = currentSearchImage();
  if (image) keepSearchImage(image);
  const historyState = {
    degoog: true,
    query,
    type: resolvedType,
    page: resolvedPage,
    imageFilter: isImageType ? { ...state.imageFilter } : undefined,
    imageId: image?.id,
  };
  const apply = (url: string) =>
    isInit
      ? history.replaceState(historyState, "", url)
      : history.pushState(historyState, "", url);

  if (state.postMethodEnabled) {
    apply(`${getBase()}/search`);
    return;
  }
  const urlParams = new URLSearchParams(query || !image ? { q: query } : {});
  if (resolvedType !== DEFAULT_SEARCH_TYPE) urlParams.set("type", resolvedType);
  if (resolvedPage > 1) urlParams.set("page", String(resolvedPage));
  if (isImageType) {
    for (const [k, v] of Object.entries(imageFilterParams(state.imageFilter))) {
      urlParams.set(k, v);
    }
  }
  apply(`${getBase()}/search?${urlParams.toString()}`);
};

export const renderSearchResponse = (
  data: SearchResponse,
  query: string,
  type: string,
  navigate: Navigate,
  opts: { fetchGlance: boolean; restorePage?: number },
): void => {
  if (currentSearchImage()) noteImageQuery(query, data.imageQuery, data.imageQueryError);
  state.currentResults = data.results;
  state.currentData = data;
  state.currentDataSeq = state.searchSeq;
  state.lastPage = declaredPages(data.totalPages);

  const metaText = t("search-templates.status.done", {
    count: String(data.results.length),
    time: (data.totalTime / 1000).toFixed(2),
  });
  setResultsMeta(metaText);

  const glanceEl = document.getElementById(GLANCE_CONTAINER_ID);
  const sidebar = document.getElementById("results-sidebar");
  const isImageType = isImageSearchType(type);

  if (isImageType) {
    if (glanceEl) clear(glanceEl);
    renderImgEngines(data.engineTimings ?? []);
    if (sidebar) clear(sidebar);
  } else {
    if (opts.fetchGlance) void streamGlancePanels(query, data.results);
    void streamSlotPanels(query, data.results);
    renderSidebar(data, navigate, {
      sidebarTopPanels: currentKnowledgePanels(),
    });
  }
  const infinite = infiniteScrollOn() && !isImageType;
  renderResults(data.results, { paginate: !infinite });
  if (infinite) armInfinite(type, opts.restorePage ?? 1);
};
