import { render } from "../../../../shared/ui/tribute/dom";
import { InfiniteSentinel } from "./infinite-sentinel";
import { InfiniteSkeleton } from "./infinite-skeleton";
import { SENTINEL_CLASS, SKELETON_CLASS } from "./infinite-scroll-classes";
import { SkeletonMoreResults } from "../../../animations/skeleton/skeleton-more-results";
import { isCurrentSearch, state } from "../../../state";
import { getBase } from "../../../utils/net/base-url";
import {
  isImageSearchType,
  type ScoredResult,
  type SearchResponse,
} from "../../../../shared/search-types";
import { declaredPages } from "../../../utils/search/search-helpers";
import { showJunk, visibleResults } from "../../../utils/search/junk/junk-results";
import { JunkNotice } from "../../../utils/search/junk/junk-notice";
import { NoticeButton } from "../../../utils/search/junk/notice-button";
import { NoResults } from "../../../../shared/ui/components/feedback/no-results";
import { focusResult } from "../../../utils/search/junk/junk-notice-render";
import { hasMorePages } from "../../../utils/pagination/page-flow";
import { fetchResultsPage } from "../../../utils/net/url";
import { mergeEngineTimings } from "../../../utils/search/engine-stats/engine-stats";
import { renderEngineStats } from "../sidebar/render-sidebar";
import { appendResults, renderResults } from "../render";
import { canStreamPages } from "../../../utils/search/streaming/stream-request";
import {
  streamAppendPage,
  type AppendedPage,
} from "../../../utils/search/streaming/stream-append";

const PULL_RATIOS = [0, 0.2, 0.4, 0.6, 0.8, 1];
const LOAD_ROOT_MARGIN = "0px 0px 320px";
const SKELETON_COUNT = 3;
const MAX_EMPTY_PAGES = 2;

const t = window.scopedT("themes/degoog");

let observer: IntersectionObserver | null = null;
let sentinel: HTMLElement | null = null;
let loading = false;
let exhausted = false;
let pauseNotice: Element | null = null;
let emptyPages = 0;
let hiddenFrom: number | null = null;

const _detached = (node: JSX.Element): Element | null => {
  const wrapper = document.createElement("div");
  render(node, wrapper);
  return wrapper.firstElementChild;
};

const _hasMorePages = (): boolean =>
  hasMorePages(state.currentPage, state.lastPage, exhausted);

export const teardownInfinite = (): void => {
  observer?.disconnect();
  observer = null;
  sentinel?.remove();
  sentinel = null;
  pauseNotice?.remove();
  pauseNotice = null;
  emptyPages = 0;
  hiddenFrom = null;
  loading = false;
  exhausted = false;
};

function _countEmpty(results: ScoredResult[], startIndex: number): void {
  if (visibleResults(results).length > 0) {
    emptyPages = 0;
    hiddenFrom = null;
    return;
  }
  emptyPages += 1;
  if (results.length > 0) hiddenFrom ??= startIndex;
}

function _pause(): void {
  const firstHidden = hiddenFrom;
  teardownInfinite();
  const onMore = (): void => setupInfinite(state.currentType);
  const onShow = (): void => {
    showJunk();
    renderResults(state.currentResults, { paginate: false });
    setupInfinite(state.currentType);
    focusResult(firstHidden ?? 0);
  };
  pauseNotice = _detached(
    firstHidden === null ? (
      <NoResults>
        <NoticeButton label={t("search-templates.load-more")} onClick={onMore} />
      </NoResults>
    ) : (
      <JunkNotice onShow={onShow} onMore={onMore} />
    ),
  );
  if (pauseNotice) document.getElementById("results-list")?.after(pauseNotice);
}

const _setPull = (ratio: number): void => {
  sentinel?.style.setProperty("--degoog-pull", ratio.toFixed(3));
};

const _rearm = (): void => {
  if (!observer || !sentinel) return;
  observer.unobserve(sentinel);
  observer.observe(sentinel);
};

const _showSkeleton = (): void => {
  if (!sentinel) return;
  sentinel.classList.add(`${SENTINEL_CLASS}--loading`);
  const skeleton = _detached(
    <InfiniteSkeleton>
      <SkeletonMoreResults count={SKELETON_COUNT} />
    </InfiniteSkeleton>,
  );
  if (skeleton) sentinel.appendChild(skeleton);
};

const _clearSkeleton = (): void => {
  if (!sentinel) return;
  sentinel.classList.remove(`${SENTINEL_CLASS}--loading`);
  sentinel.querySelector(`.${SKELETON_CLASS}`)?.remove();
};

interface LoadedPage extends AppendedPage {
  rendered: boolean;
}

const _jsonPage = async (page: number): Promise<LoadedPage | null> => {
  const res = await fetchResultsPage(state.currentType, page);
  if (!res.ok) return null;
  const data = (await res.json()) as SearchResponse;
  return {
    results: data.results ?? [],
    fetched: data.results?.length ?? 0,
    totalPages: data.totalPages,
    engineTimings: data.engineTimings ?? [],
    rendered: false,
  };
};

const _loadPage = async (
  page: number,
  startIndex: number,
  onFirstRows: () => void,
): Promise<LoadedPage | null> => {
  if (!canStreamPages()) return _jsonPage(page);
  const streamed = await streamAppendPage(page, startIndex, onFirstRows);
  return streamed ? { ...streamed, rendered: true } : null;
};

const _syncHistory = (): void => {
  if (state.postMethodEnabled) return;
  const params = new URLSearchParams(window.location.search);
  if (!params.get("q")) return;
  if (state.currentPage > 1) params.set("loaded", String(state.currentPage));
  else params.delete("loaded");
  const historyState = {
    ...(window.history.state ?? {}),
    degoog: true,
    query: state.currentBangQuery || state.currentQuery,
    type: state.currentType,
    page: 1,
    loaded: state.currentPage,
  };
  history.replaceState(
    historyState,
    "",
    `${getBase()}/search?${params.toString()}`,
  );
};

const _applyPage = async (
  page: number,
  showSkeleton: boolean,
): Promise<boolean> => {
  const seq = state.searchSeq;
  const startIndex = state.currentResults.length;
  if (showSkeleton) _showSkeleton();

  try {
    const data = await _loadPage(page, startIndex, () => {
      if (showSkeleton) _clearSkeleton();
    });
    if (!isCurrentSearch(seq)) return false;
    const results: ScoredResult[] = data?.results ?? [];
    state.currentPage = page;
    if (state.currentData?.engineTimings) {
      state.currentData.engineTimings = mergeEngineTimings(
        state.currentData.engineTimings,
        data?.engineTimings ?? [],
        page,
      );
      renderEngineStats(state.currentData.engineTimings, () => undefined);
    }
    if (results.length === 0 && (data?.fetched ?? 0) === 0) {
      exhausted = true;
      teardownInfinite();
      return false;
    }
    state.currentResults = state.currentResults.concat(results);
    if (state.currentData) state.currentData.results = state.currentResults;

    const declared = declaredPages(data?.totalPages);
    if (declared !== null) state.lastPage = Math.max(declared, page);

    if (!data?.rendered) appendResults(results, startIndex);
    _syncHistory();
    if (!_hasMorePages()) {
      teardownInfinite();
      return true;
    }
    _countEmpty(results, startIndex);
    if (emptyPages < MAX_EMPTY_PAGES) return true;
    _pause();
    return false;
  } catch (err) {
    console.warn("[infinite-scroll] next page failed", err);
    if (!isCurrentSearch(seq)) return false;
    exhausted = true;
    teardownInfinite();
    return false;
  } finally {
    if (isCurrentSearch(seq)) {
      if (showSkeleton) _clearSkeleton();
      _setPull(0);
      _rearm();
    }
  }
};

const _loadNext = async (): Promise<void> => {
  if (loading || !_hasMorePages()) return;
  const seq = state.searchSeq;
  loading = true;
  try {
    await _applyPage(state.currentPage + 1, true);
  } finally {
    if (isCurrentSearch(seq)) loading = false;
  }
};

export const restoreInfinitePages = async (
  targetPage: number,
): Promise<void> => {
  if (loading || targetPage <= state.currentPage) return;
  const seq = state.searchSeq;
  loading = true;
  try {
    for (let page = state.currentPage + 1; page <= targetPage; page++) {
      if (!_hasMorePages()) break;
      const loadedPage = await _applyPage(page, false);
      if (!loadedPage) break;
    }
  } finally {
    if (isCurrentSearch(seq)) loading = false;
  }
};

export const setupInfinite = (type: string): void => {
  teardownInfinite();
  if (isImageSearchType(type)) return;

  const container = document.getElementById("results-list");
  if (!container || visibleResults(state.currentResults).length === 0) return;
  if (!_hasMorePages()) return;

  const sentinelEl = _detached(<InfiniteSentinel />);
  if (!sentinelEl) return;
  container.after(sentinelEl);
  sentinel = sentinelEl as HTMLElement;

  observer = new IntersectionObserver(
    (entries) => {
      const entry = entries[0];
      if (!entry) return;
      _setPull(entry.intersectionRatio);
      if (entry.isIntersecting && !loading) void _loadNext();
    },
    { rootMargin: LOAD_ROOT_MARGIN, threshold: PULL_RATIOS },
  );
  observer.observe(sentinel);
};

export const armInfinite = (type: string, restorePage: number): void => {
  setupInfinite(type);
  if (sentinel && restorePage > 1) void restoreInfinitePages(restorePage);
};
