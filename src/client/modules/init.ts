import { initLuckyAnimation } from "../animations/lucky-animation";
import {
  CENTERED_MODE,
  DISPLAY_ENGINE_PERFORMANCE,
  DISPLAY_SEARCH_SUGGESTIONS,
  HIDE_URL_PARAMS,
  INLINE_GIF_PLAYBACK,
  OPEN_IN_NEW_TAB_KEY,
  POST_PAGE_KEY,
  POST_QUERY_KEY,
  POST_TYPE_KEY,
  REGION_KEY,
  SHOW_RESULT_DATES,
  STICKY_SIDEBAR,
} from "../constants";
import { state, defaultImageFilter } from "../state";
import { normalizeRegion } from "../../shared/region";
import { hideAcDropdown, initAutocomplete } from "../utils/autocomplete/autocomplete";
import { idbGet } from "../utils/storage/db";
import { recordSettingsReturn, showHome } from "../utils/navigation/navigation";
import { performSearch } from "../utils/search/actions/search-actions-perform";
import { applyUovaStorage } from "../utils/app/uovadipasqua";
import { initTheme } from "../utils/app/theme";
import { exposeThemesApi } from "../utils/app/theme-choice";
import { applyDefaults } from "../utils/storage/sync";
import { initOptionsDropdown } from "../utils/options-dropdown/time-filter";
import { initImgFilters } from "./filters/image-filters";
import { initMediaPreview } from "./media/media-preview";
import { onOverlayPop } from "../utils/navigation/overlay-history";
import { performTabSearch } from "./tabs/tab-search";
import { initTabs } from "./tabs/tabs";
import { initRegions } from "./layout/regions";
import { initRegionEvents } from "./layout/region-events";
import { initHomeCards } from "./layout/home-cards";
import { initPressKeys } from "../utils/dom/press-keys";
import { initSwitchTabs } from "../utils/dom/switch-tabs";

import { copyTextToClipboard } from "../utils/dom/clipboard";
import { initChartKeys } from "../utils/dom/chart-keys";
import { initCopyButtons } from "../utils/dom/copy-buttons";
import { initPluginFields } from "../utils/dom/plugin-fields";
import { initInstallPrompt } from "../utils/app/install-prompt";
import { initLeakWatch } from "../utils/app/leak-watch";
import { initPrivacyPolicyLink } from "./modals/privacy-modal/privacy-modal";
import { initKeyboardShortcuts } from "../shortcuts/keyboard-shortcuts";
import { initShortcuts } from "../shortcuts/init";
import { isSearchTaken } from "../utils/search/search-start";
import { initSearchBarActions } from "../utils/search/search-bar-actions";
import { renderPageTemplates } from "./renderer/render-page";
import { readDailyLogo, renderDailyLogo } from "./daily-logo";
import { initResultActions } from "./result-actions";
import { exposeResultsApi } from "./renderer/media/result-ranking";
import { initHomeWizard } from "./wizard/wizard";
import { getBase } from "../utils/net/base-url";
import { takeCaughtSearch } from "../utils/net/caught-search";
import {
  hideSearchFromAddress,
  loadPostMethod,
  refreshPostMethod,
} from "../utils/net/post-method";
import {
  RESULTS_CLEAR_BUTTON_ID,
  syncResultsClearButton,
} from "../utils/search/results-clear-button";
import { isSettingsPathname } from "../utils/settings/settings-path";
import { type ImageFilter, readImageFilter } from "../../shared/image-filter";
import {
  DEFAULT_SEARCH_TYPE,
  IMAGE_SEARCH_TYPE,
  isImageSearchType,
  isTabType,
  stripTabTypePrefix,
} from "../../shared/search-types";
import {
  currentSearchImage,
  handOffHomeImage,
  homeSearchImage,
  initSearchImage,
  onSearchImageSubmit,
  RESULTS_INPUT_ID,
  restoreSearchImage,
  useSearchImage,
} from "./search-image/search-image";
import { readSearchImage } from "./search-image/search-image-store";

type DegoogHistoryState = {
  degoog: boolean;
  query: string;
  type: string;
  page: number;
  loaded?: number;
  imageFilter?: ImageFilter;
  imageId?: string;
};

const _navigateToSearch = (query: string, type?: string): void => {
  if (
    type !== IMAGE_SEARCH_TYPE &&
    isSearchTaken(query, type ?? DEFAULT_SEARCH_TYPE)
  )
    return;
  if (state.postMethodEnabled) {
    // Little hack to ensure we do not send the query in the URL
    sessionStorage.setItem(POST_QUERY_KEY, query);
    if (type) sessionStorage.setItem(POST_TYPE_KEY, type);
    window.location.href = `${getBase()}/search`;
    return;
  }
  const params = new URLSearchParams(query ? { q: query } : {});
  if (type) params.set("type", type);
  window.location.href = `${getBase()}/search?${params.toString()}`;
};

const _historyImageId = (): string | undefined =>
  (history.state as DegoogHistoryState | null)?.imageId;

function _searchFromResults(query: string): void {
  const image = currentSearchImage();
  const fresh = !!image && image.id !== _historyImageId();
  void performSearch(query, fresh ? IMAGE_SEARCH_TYPE : undefined);
}

const _search = (query: string, type?: string): void => {
  const q = typeof query === "string" ? query.trim() : "";
  if (!q) return;
  const t = typeof type === "string" && type ? type : undefined;
  const onResults = /^\/search\/?$/.test(
    window.location.pathname.slice(getBase().length),
  );
  if (onResults) {
    const input = document.getElementById(
      "results-search-input",
    ) as HTMLInputElement | null;
    if (input) input.value = q;
    void performSearch(q, t);
    return;
  }
  _navigateToSearch(q, t);
};

export async function init(): Promise<void> {
  initLeakWatch();
  exposeThemesApi();
  await applyDefaults();
  await loadPostMethod();

  const dailyLogo = await readDailyLogo();
  renderPageTemplates();
  initRegions();
  initRegionEvents();
  initHomeCards();
  initPressKeys();
  initSwitchTabs();
  initChartKeys();
  initCopyButtons();
  initPluginFields();
  if (dailyLogo) renderDailyLogo(dailyLogo, _search);
  initPrivacyPolicyLink();
  void applyUovaStorage();
  void initHomeWizard();

  document.body.addEventListener(
    "click",
    (e) => {
      if (e.defaultPrevented) return;
      if (e.button !== 0 || e.metaKey || e.ctrlKey || e.shiftKey || e.altKey)
        return;
      const a = (e.target as HTMLElement).closest<HTMLAnchorElement>("a[href]");
      if (!a) return;
      let url: URL;
      try {
        url = new URL(a.href);
      } catch {
        return;
      }
      if (url.origin !== location.origin) return;
      if (!isSettingsPathname(url.pathname)) return;
      recordSettingsReturn();
    },
    true,
  );

  const searchInput = document.getElementById(
    "search-input",
  ) as HTMLInputElement | null;
  const resultsInput = document.getElementById(
    "results-search-input",
  ) as HTMLInputElement | null;
  const clearSearchButton = document.getElementById(
    RESULTS_CLEAR_BUTTON_ID,
  ) as HTMLButtonElement | null;

  clearSearchButton?.addEventListener("click", () => {
    if (resultsInput) {
      resultsInput.value = "";
      syncResultsClearButton("");
      hideAcDropdown(document.getElementById("ac-dropdown-results"));
      resultsInput.focus();
    }
  });

  document
    .getElementById("search-form-home")
    ?.addEventListener("submit", (e) => {
      e.preventDefault();
      const query = searchInput?.value.trim() ?? "";
      const image = homeSearchImage();
      if (image) {
        handOffHomeImage(image);
        _navigateToSearch(query, IMAGE_SEARCH_TYPE);
        return;
      }
      if (!query) return;
      _navigateToSearch(query);
    });

  onSearchImageSubmit((inputId) => {
    if (inputId === RESULTS_INPUT_ID) {
      if (resultsInput) _searchFromResults(resultsInput.value);
      return;
    }
    (document.getElementById("search-form-home") as HTMLFormElement | null)?.requestSubmit();
  });

  resultsInput?.addEventListener("keydown", (e) => {
    if (e.isComposing) return;
    if (e.key === "Enter" && resultsInput) _searchFromResults(resultsInput.value);
  });

  resultsInput?.addEventListener("input", () => {
    if (resultsInput) syncResultsClearButton(resultsInput.value);
  });

  document
    .getElementById("results-search-btn")
    ?.addEventListener("click", () => {
      if (resultsInput) _searchFromResults(resultsInput.value);
    });

  document.querySelector(".results-logo")?.addEventListener("click", (e) => {
    e.preventDefault();
    showHome();
    if (searchInput) {
      searchInput.value = "";
      searchInput.focus();
    }
  });

  initAutocomplete(
    searchInput,
    document.getElementById("ac-dropdown-home"),
    (q) => {
      if (searchInput) searchInput.value = q;
      document
        .getElementById("search-form-home")
        ?.dispatchEvent(
          new Event("submit", { cancelable: true, bubbles: true }),
        );
    },
  );
  initAutocomplete(
    resultsInput,
    document.getElementById("ac-dropdown-results"),
    (q) => void performSearch(q),
  );
  initSearchBarActions();
  initKeyboardShortcuts();
  initShortcuts();
  initLuckyAnimation();
  initTabs();
  initMediaPreview();
  void initTheme();
  initOptionsDropdown();
  initImgFilters((q, t) => void performSearch(q, t));
  initInstallPrompt();
  initResultActions();

  void idbGet<boolean>(OPEN_IN_NEW_TAB_KEY).then((v) => {
    if (v !== null) state.openInNewTab = v;
  });
  void idbGet<boolean>(DISPLAY_ENGINE_PERFORMANCE).then((v) => {
    if (v !== null) state.displayEnginePerformance = v;
  });
  void idbGet<boolean>(DISPLAY_SEARCH_SUGGESTIONS).then((v) => {
    if (v !== null) state.displaySearchSuggestions = v;
  });
  void idbGet<boolean>(INLINE_GIF_PLAYBACK).then((v) => {
    if (v !== null) state.inlineGifPlayback = v;
  });
  void idbGet<boolean>(SHOW_RESULT_DATES).then((v) => {
    if (v !== null) state.showResultDates = v;
  });
  void idbGet<boolean>(STICKY_SIDEBAR).then((v) => {
    if (v !== null) state.stickySidebar = v;
    document
      .getElementById("sidebar-col")
      ?.classList.toggle("is-sticky", state.stickySidebar);
  });
  void idbGet<boolean>(CENTERED_MODE).then((v) => {
    document
      .getElementById("results-page")
      ?.classList.toggle("centered-mode", v ?? false);
  });

  const sidebarCol = document.getElementById("sidebar-col");
  const resultsMain = document.getElementById("results-main");
  if (sidebarCol && resultsMain) {
    new ResizeObserver(() => {
      resultsMain.style.setProperty(
        "--sidebar-height",
        `${sidebarCol.offsetHeight}px`,
      );
    }).observe(sidebarCol);
  }

  document.body.addEventListener("click", (e) => {
    const btn = (e.target as HTMLElement).closest<HTMLElement>(".uuid-copy");
    if (!btn || !btn.dataset.uuid) return;
    e.preventDefault();
    e.stopPropagation();
    const uuid = btn.dataset.uuid;
    btn.dataset.label ??= btn.textContent ?? "";
    const label = btn.dataset.label;
    const done = (): void => {
      if (btn.dataset.copied) btn.textContent = btn.dataset.copied;
      setTimeout(() => {
        btn.textContent = label;
      }, 1500);
    };
    void copyTextToClipboard(uuid).then((ok) => {
      if (ok) done();
    });
  });

  state.currentRegion = normalizeRegion(await idbGet<string>(REGION_KEY));

  const hideUrlParams = await idbGet<boolean>(HIDE_URL_PARAMS);
  if (hideUrlParams !== null) state.hideUrlParams = hideUrlParams;

  exposeResultsApi(_search);
  void initSearchImage();
  const restoredImage = restoreSearchImage(_historyImageId());

  const params = (await takeCaughtSearch()) ?? new URLSearchParams(window.location.search);
  const q = params.get("q");
  const postQuery = sessionStorage.getItem(POST_QUERY_KEY);
  const postType = sessionStorage.getItem(POST_TYPE_KEY);
  const postPage = sessionStorage.getItem(POST_PAGE_KEY);

  if (postQuery) sessionStorage.removeItem(POST_QUERY_KEY);
  if (postType) sessionStorage.removeItem(POST_TYPE_KEY);
  if (postPage) sessionStorage.removeItem(POST_PAGE_KEY);

  const resolvedQ = q || postQuery;
  if (restoredImage) useSearchImage(restoredImage);
  const type =
    params.get("type") || postType || (restoredImage ? IMAGE_SEARCH_TYPE : DEFAULT_SEARCH_TYPE);
  const page = parseInt(params.get("page") ?? postPage ?? "1", 10) || 1;
  const loadedPage = parseInt(params.get("loaded") ?? "1", 10) || 1;
  state.restoreInfinitePage = isTabType(type)
    ? 1
    : Math.max(page, loadedPage);

  if (isImageSearchType(type)) state.imageFilter = readImageFilter(params);

  if (state.postMethodEnabled && q) {
    state.currentQuery = q;
    hideSearchFromAddress({
      ...(history.state as DegoogHistoryState | null),
      degoog: true,
      query: q,
      type,
      page,
      loaded: loadedPage,
      imageFilter: isImageSearchType(type) ? { ...state.imageFilter } : undefined,
    } satisfies DegoogHistoryState);
  }

  if (restoredImage) {
    state.isInitialLoad = true;
    void performSearch(resolvedQ ?? "", type, page);
  } else if (resolvedQ) {
    state.isInitialLoad = true;
    if (searchInput) searchInput.value = resolvedQ;
    if (isTabType(type)) {
      void (async () => {
        const { getPluginTabIds } = await import("./tabs/tabs");
        await getPluginTabIds();
        performTabSearch(resolvedQ, stripTabTypePrefix(type), page);
      })();
    } else {
      void performSearch(resolvedQ, type, page);
    }
  } else if (state.postMethodEnabled && !state.currentQuery) {
    const hs = window.history.state as DegoogHistoryState | null;
    if (hs?.degoog && hs.query) {
      state.isInitialLoad = true;
      if (searchInput) searchInput.value = hs.query;
      if (resultsInput) resultsInput.value = hs.query;
      if (isTabType(hs.type ?? "")) {
        void performTabSearch(hs.query, stripTabTypePrefix(hs.type), hs.page);
      } else {
        void performSearch(hs.query, hs.type, hs.page);
      }
    }
  }

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void refreshPostMethod();
  });

  window.addEventListener("pageshow", async () => {
    await refreshPostMethod();
    state.currentRegion = normalizeRegion(await idbGet<string>(REGION_KEY));
    const restoredParams = new URLSearchParams(window.location.search);
    const restoredQ = restoredParams.get("q");
    if (restoredQ) {
      if (searchInput && !searchInput.value) {
        searchInput.value = restoredQ;
        searchInput.defaultValue = restoredQ;
      }
      if (resultsInput && !resultsInput.value) {
        resultsInput.value = restoredQ;
        resultsInput.defaultValue = restoredQ;
      }
      if (resultsInput) syncResultsClearButton(resultsInput.value);
      return;
    }

    if (!state.postMethodEnabled) return;
    if (state.currentQuery || state.currentData) return;

    const hs = window.history.state as DegoogHistoryState | null;
    if (hs?.degoog && hs.query) {
      state.isInitialLoad = true;
      if (searchInput && !searchInput.value) searchInput.value = hs.query;
      if (resultsInput && !resultsInput.value) resultsInput.value = hs.query;
      if (isTabType(hs.type ?? "")) {
        void performTabSearch(hs.query, stripTabTypePrefix(hs.type), hs.page);
      } else {
        void performSearch(hs.query, hs.type, hs.page);
      }
    }
  });

  window.addEventListener("popstate", (e) => {
    if (onOverlayPop(e)) return;

    const hs = e.state as DegoogHistoryState | null;
    useSearchImage(readSearchImage(hs?.imageId));
    if (hs?.degoog) {
      state.isInitialLoad = true;
      state.imageFilter = hs.imageFilter
        ? { ...hs.imageFilter }
        : defaultImageFilter();
      if (isTabType(hs.type ?? "")) {
        void performTabSearch(hs.query, stripTabTypePrefix(hs.type), hs.page);
      } else {
        state.restoreInfinitePage = Math.max(hs.page || 1, hs.loaded || 1);
        void performSearch(hs.query, hs.type, hs.page);
      }
      return;
    }
    const popParams = new URLSearchParams(window.location.search);
    const popQ = popParams.get("q");
    if (popQ) {
      const popType = popParams.get("type") || DEFAULT_SEARCH_TYPE;
      const popPage = parseInt(popParams.get("page") ?? "1", 10) || 1;
      const popLoadedPage = parseInt(popParams.get("loaded") ?? "1", 10) || 1;
      state.restoreInfinitePage = isTabType(popType)
        ? 1
        : Math.max(popPage, popLoadedPage);
      if (isImageSearchType(popType)) state.imageFilter = readImageFilter(popParams);
      else state.imageFilter = defaultImageFilter();
      state.isInitialLoad = true;
      if (isTabType(popType)) {
        void performTabSearch(popQ, stripTabTypePrefix(popType), popPage);
      } else {
        void performSearch(popQ, popType, popPage);
      }
      return;
    }

    if (state.postMethodEnabled) {
      window.location.reload();
    }
  });
}
