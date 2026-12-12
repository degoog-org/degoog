export const RESULTS_CLEAR_BUTTON_ID = "results-search-clear-btn";

export function syncResultsClearButton(value: string): void {
  document
    .getElementById(RESULTS_CLEAR_BUTTON_ID)
    ?.setAttribute("style", value.length > 0 ? "" : "display:none");
}
