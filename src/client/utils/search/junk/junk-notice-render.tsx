import { render } from "../../../../shared/ui/tribute/dom";
import { JunkNotice } from "./junk-notice";
import { showJunk } from "./junk-results";

export function focusResult(index: number): void {
  document
    .querySelectorAll<HTMLElement>("#results-list a.result-title")
    [index]?.focus();
}

export function renderJunkNotice(container: HTMLElement, showResults: () => void): void {
  const onShow = (): void => {
    showJunk();
    showResults();
    focusResult(0);
  };
  render(<JunkNotice onShow={onShow} />, container);
}
