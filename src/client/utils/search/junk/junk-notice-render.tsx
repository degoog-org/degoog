import { render } from "../../../../shared/ui/tribute/dom";
import { JunkNotice } from "./junk-notice";
import { showJunk } from "./junk-results";

export function renderJunkNotice(container: HTMLElement, showResults: () => void): void {
  const onShow = (): void => {
    showJunk();
    showResults();
    container.querySelector<HTMLElement>("a.result-title")?.focus();
  };
  render(<JunkNotice onShow={onShow} />, container);
}
