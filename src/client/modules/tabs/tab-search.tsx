import { teardownInfinite } from "../renderer/infinite-scroll/infinite-scroll";
import { render } from "../../../shared/ui/tribute/dom";
import { NoResults } from "../../../shared/ui/components/feedback/no-results";
import { PaginationWrap } from "../../utils/pagination/pagination-wrap";
import { beginSearch, isCurrentSearch, resetPaging, state } from "../../state";
import {
  isEngineTabId,
  isImageSearchType,
  type ScoredResult,
  type SearchResponse,
  stripEngineTabPrefix,
  toTabType,
} from "../../../shared/search-types";
import { fetchStreamingConfig } from "../../utils/search/streaming/streaming-config";
import { streamsProgressively } from "../../utils/search/streaming/stream-request";
import { Pagination } from "../../utils/pagination/pagination";
import {
  currentKnowledgePanels,
  streamSlotPanels,
} from "../../utils/search/search-utils";
import {
  abortStreamingSearch,
  performStreamingSearch,
} from "../../utils/search/streaming/streaming-search";
import { renderTemplate } from "../../utils/dom/template";
import { destroyMediaObserver, setupMediaObserver } from "../media/media-scroll";
import { renderSidebar } from "../renderer/sidebar/render-sidebar";
import {
  buildResultContext,
  hydrateFavicons,
  renderResults,
} from "../renderer/render";
import { renderImgEngines } from "../filters/image-filters";
import { getBase } from "../../utils/net/base-url";
import { buildSearchBody, buildSearchParams } from "../../utils/net/url";
import { appendSearchAuthParams, searchAuthHeaders } from "../../utils/net/request";
import { getEngines } from "../../utils/search/engines";
import { visibleResults } from "../../utils/search/junk/junk-results";
import { renderJunkNotice } from "../../utils/search/junk/junk-notice-render";
import { prepareResultsUi } from "../../utils/search/actions/search-actions-render";

const t = window.scopedT("themes/degoog");

export async function performTabSearch(
  query: string,
  tabId: string,
  page = 1,
): Promise<void> {
  if (!query.trim()) return;
  destroyMediaObserver();
  teardownInfinite();
  const seq = beginSearch();

  const tabType = toTabType(tabId);
  const isImageType = isImageSearchType(tabType);

  void import("../filters/image-filters").then(({ syncImgFilters }) =>
    syncImgFilters(tabType),
  );

  const isInit = state.isInitialLoad;
  state.isInitialLoad = false;

  const engineType = isEngineTabId(tabId) ? stripEngineTabPrefix(tabId) : "";
  const streamingConfig = engineType ? await fetchStreamingConfig() : null;
  if (!isCurrentSearch(seq)) return;
  if (streamingConfig) {
    return performStreamingSearch(
      query,
      engineType,
      (q) => void performTabSearch(q, tabId),
      isInit,
      1,
      { page, progressive: streamsProgressively(streamingConfig, engineType) },
    );
  }
  abortStreamingSearch();

  state.currentQuery = query;
  state.currentBangQuery = "";
  state.currentType = tabType;
  resetPaging(page);
  destroyMediaObserver();
  teardownInfinite();

  prepareResultsUi(query, tabType);
  const resultsMeta = document.getElementById("results-meta");
  const resultsList = document.getElementById("results-list");
  const pagination = document.getElementById("pagination");

  const urlParams = new URLSearchParams({ q: query, type: tabType });
  if (page > 1) urlParams.set("page", String(page));
  const tabHistoryState = { degoog: true, query, type: tabType, page };
  if (state.postMethodEnabled) {
    if (isInit) {
      history.replaceState(tabHistoryState, "", `${getBase()}/search`);
    } else {
      history.pushState(tabHistoryState, "", `${getBase()}/search`);
    }
  } else {
    const getUrl = `${getBase()}/search?${urlParams.toString()}`;
    if (isInit) {
      history.replaceState(tabHistoryState, "", getUrl);
    } else {
      history.pushState(tabHistoryState, "", getUrl);
    }
  }

  try {
    const engines = await getEngines();
    const res = state.postMethodEnabled
      ? await fetch(`${getBase()}/api/tab-search`, {
          method: "POST",
          body: JSON.stringify({
            ...buildSearchBody(query, engines, tabType, page),
            tab: tabId,
            page,
          }),
          headers: {
            "Content-Type": "application/json",
            ...searchAuthHeaders(),
          },
        })
      : await fetch(appendSearchAuthParams(_tabSearchUrl(query, engines, tabType, tabId, page)));
    const data = (await res.json()) as {
      results: ScoredResult[];
      totalPages?: number;
      page?: number;
      engineTimings?: SearchResponse["engineTimings"];
      totalTime?: number;
    };
    if (!isCurrentSearch(seq)) return;

    state.currentResults = data.results || [];
    const timings = data.engineTimings ?? [];
    const totalTime = data.totalTime ?? 0;
    if (resultsMeta)
      resultsMeta.textContent =
        totalTime > 0
          ? `${data.results?.length ?? 0} results (${(totalTime / 1000).toFixed(2)}s)`
          : `${data.results?.length ?? 0} results`;

    const currentData: SearchResponse = {
      results: state.currentResults,
      query,
      totalTime,
      type: tabType,
      engineTimings: timings,
      relatedSearches: [],
    };
    state.currentData = currentData;
    state.currentDataSeq = seq;

    if (isImageType) {
      renderImgEngines(timings);
      renderResults(data.results || []);
      setupMediaObserver("images");
      return;
    }

    _renderTabResults(data.results || [], resultsList);

    if (data.totalPages && data.totalPages > 1 && pagination && !isImageType) {
      _renderTabPagination(pagination, data.totalPages, page, query, tabId);
    }
  } catch (err) {
    console.error("[tab-search] search failed", err);
    if (!isCurrentSearch(seq)) return;
    if (resultsMeta) resultsMeta.textContent = "";
    if (resultsList)
      render(
        <NoResults>{t("search-templates.search-failed")}</NoResults>,
        resultsList,
      );
    return;
  }

  const currentData = state.currentData;
  if (!currentData || isImageType) return;

  void streamSlotPanels(query, state.currentResults);
  try {
    renderSidebar(currentData, (q) => void performTabSearch(q, tabId), {
      sidebarTopPanels: currentKnowledgePanels(),
    });
  } catch (err) {
    console.warn("[tab-search] sidebar render failed", err);
  }
}

const _tabSearchUrl = (
  query: string,
  engines: Record<string, boolean>,
  tabType: string,
  tabId: string,
  page: number,
): string => {
  const params = buildSearchParams(query, engines, tabType, page);
  params.delete("type");
  params.set("tab", tabId);
  params.set("page", String(page));
  return `${getBase()}/api/tab-search?${params.toString()}`;
};

function _renderTabResults(
  results: ScoredResult[],
  container: HTMLElement | null,
): void {
  if (!container) return;
  if (results.length === 0) {
    render(<NoResults>{t("search-templates.no-results")}</NoResults>, container);
    return;
  }

  const visible = visibleResults(results);
  if (visible.length === 0) {
    renderJunkNotice(container, () => _renderTabResults(results, container));
    return;
  }

  container.innerHTML = visible
    .map((r) => {
      const ctx = buildResultContext(r);
      ctx.link_target = "_blank";
      return renderTemplate("degoog-result", ctx) ?? "";
    })
    .join("");
  hydrateFavicons(container);
}

function _renderTabPagination(
  container: HTMLElement,
  totalPages: number,
  activePage: number,
  query: string,
  tabId: string,
): void {
  render(
    <PaginationWrap>
      <Pagination totalPages={totalPages} activePage={activePage} />
    </PaginationWrap>,
    container,
  );
  container.querySelectorAll<HTMLElement>("[data-page]").forEach((el) => {
    el.addEventListener("click", (e) => {
      e.preventDefault();
      const pageNum = parseInt(el.dataset.page ?? "0", 10);
      if (pageNum >= 1 && pageNum <= totalPages) {
        void performTabSearch(query, tabId, pageNum);
      }
    });
  });
}
