import { state } from "../../../state";
import type { ScoredResult } from "../../../../shared/search-types";

const _hidesJunk = (): boolean =>
  state.hideJunkResults && state.junkShownSeq !== state.searchSeq;

export const visibleResults = (results: ScoredResult[]): ScoredResult[] =>
  _hidesJunk() ? results.filter((r) => !r.junk) : results;

export function showJunk(): void {
  state.junkShownSeq = state.searchSeq;
}
