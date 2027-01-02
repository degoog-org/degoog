import { clear, render } from "../../../shared/ui/tribute/dom";
import { LoadingDots } from "../../../shared/ui/components/feedback/loading-dots";
import { isCurrentSearch, state } from "../../state";
import {
  type EngineTiming,
  type ScoredResult,
} from "../../../shared/search-types";
import { fetchResultsPage } from "../../utils/net/url";
import {
  aggregatePageTimings,
  ensurePageTimings,
  recordPageTimings,
} from "../../utils/search/engine-stats/page-timings";
import { slashlessUrl } from "../../utils/search/streaming/page-rows";
import { RESULTS_READY } from "../renderer/media/result-ranking";

let mediaObserver: IntersectionObserver | null = null;
let appendMediaCardsRef:
  | ((
      grid: HTMLElement,
      results: ScoredResult[],
      type: "image" | "video",
    ) => void)
  | null = null;
let renderMediaTimingsRef: ((timings: EngineTiming[]) => void) | null = null;

export function registerAppendMediaCards(
  fn: (
    grid: HTMLElement,
    results: ScoredResult[],
    type: "image" | "video",
  ) => void,
): void {
  appendMediaCardsRef = fn;
}

export function registerMediaTimings(
  fn: (timings: EngineTiming[]) => void,
): void {
  renderMediaTimingsRef = fn;
}

export function destroyMediaObserver(): void {
  if (mediaObserver) {
    mediaObserver.disconnect();
    mediaObserver = null;
  }
}

export function setupMediaObserver(type: string): void {
  destroyMediaObserver();
  const sentinel = document.querySelector<HTMLElement>(
    ".media-scroll-sentinel",
  );
  if (!sentinel) return;

  mediaObserver = new IntersectionObserver(
    (entries) => {
      if (entries[0].isIntersecting && !state.mediaLoading) {
        void loadMoreMedia(type);
      }
    },
    { rootMargin: "400px" },
  );

  mediaObserver.observe(sentinel);
}

const _rearmMediaObserver = (): void => {
  const sentinel = document.querySelector<HTMLElement>(
    ".media-scroll-sentinel",
  );
  if (!mediaObserver || !sentinel) return;
  mediaObserver.unobserve(sentinel);
  mediaObserver.observe(sentinel);
};

export async function loadMoreMedia(type: string): Promise<void> {
  const page = state.imagePage;
  const nextPage = page + 1;
  if (nextPage > state.imageLastPage || state.mediaLoading) return;

  state.mediaLoading = true;
  const seq = state.searchSeq;
  const sentinel = document.querySelector<HTMLElement>(
    ".media-scroll-sentinel",
  );
  if (sentinel) render(<LoadingDots />, sentinel);

  let advanced = false;
  try {
    const res = await fetchResultsPage(type, nextPage);
    if (!isCurrentSearch(seq)) return;
    if (!res.ok) {
      console.warn("[media-scroll] next page failed", res.status);
      return;
    }

    const raw = (await res.json()) as {
      results?: ScoredResult[];
      type?: string;
      engineTimings?: EngineTiming[];
    };
    if (!isCurrentSearch(seq)) return;
    if (state.currentData) {
      ensurePageTimings(seq, page, state.currentData.engineTimings ?? []);
      recordPageTimings(seq, nextPage, raw.engineTimings ?? []);
      state.currentData.engineTimings = aggregatePageTimings(seq);
      renderMediaTimingsRef?.(state.currentData.engineTimings);
    }
    const fetched = raw.results ?? [];
    const seen = new Set(state.currentResults.map((r) => slashlessUrl(r.url)));
    const data = { results: fetched.filter((r) => !seen.has(slashlessUrl(r.url))) };
    if (fetched.length === 0) {
      state.imageLastPage = page;
    } else if (data.results.length === 0) {
      state.imagePage = nextPage;
      advanced = true;
    } else {
      state.currentResults = state.currentResults.concat(data.results);
      state.imagePage = nextPage;

      const container = document.getElementById("results-list");
      const grid = container?.querySelector<HTMLElement>(".image-grid");
      if (grid && appendMediaCardsRef) {
        appendMediaCardsRef(grid, data.results, "image");
      }
      advanced = true;
      window.dispatchEvent(new CustomEvent(RESULTS_READY));
    }
  } catch (err) {
    console.warn("[media-scroll] next page failed", err);
  } finally {
    state.mediaLoading = false;
    if (sentinel) clear(sentinel);
    if (advanced || !isCurrentSearch(seq)) _rearmMediaObserver();
  }
}
