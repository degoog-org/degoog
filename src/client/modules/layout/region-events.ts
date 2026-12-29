import { FILTER_BAR_ID, RESULTS_TABS_ID, TOOLS_PANEL_ID } from "../filters/ids";

const PARTS = { childList: true };
const EVERYTHING = {
  childList: true,
  subtree: true,
  attributes: true,
  attributeFilter: ["class", "style", "hidden", "aria-expanded"],
};

export const LAYOUT_EVENTS: ReadonlyArray<{
  event: string;
  ids: string[];
  watch: MutationObserverInit;
}> = [
  { event: "degoog-tabs-changed", ids: [RESULTS_TABS_ID], watch: EVERYTHING },
  { event: "degoog-sidebar-changed", ids: ["sidebar-col"], watch: EVERYTHING },
  { event: "degoog-filters-changed", ids: [FILTER_BAR_ID, TOOLS_PANEL_ID], watch: EVERYTHING },
  { event: "degoog-home-changed", ids: ["main-home"], watch: EVERYTHING },
  { event: "degoog-list-changed", ids: ["results-list"], watch: PARTS },
];

export function initRegionEvents(): void {
  for (const { event, ids, watch } of LAYOUT_EVENTS) {
    const parts = ids.flatMap((id) => document.getElementById(id) ?? []);
    if (parts.length === 0) continue;
    let queued = false;
    const observer = new MutationObserver(() => {
      if (queued) return;
      queued = true;
      requestAnimationFrame(() => {
        queued = false;
        window.dispatchEvent(new CustomEvent(event, { detail: { element: parts[0] } }));
      });
    });
    parts.forEach((part) => observer.observe(part, watch));
  }
}
