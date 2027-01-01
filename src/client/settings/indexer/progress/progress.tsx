import { render } from "../../../../shared/ui/tribute/dom";
import { ProgressBar } from "../../../../shared/ui/components/feedback/progress-bar";
import { percentOf } from "../../../../shared/utils/percent";

export interface ProgressUi {
  set: (done: number, total: number) => void;
  label: (text: string) => void;
  finish: (failed?: boolean) => void;
}

export const mountProgress = (host: HTMLElement): ProgressUi => {
  render(<ProgressBar />, host);

  const bar = host.querySelector<HTMLElement>(".degoog-progress");
  const fill = host.querySelector<HTMLElement>(".degoog-progress-fill");
  const label = host.querySelector<HTMLElement>(".degoog-progress-label");

  return {
    set: (done, total) => {
      const value = percentOf(done, total);
      if (fill) fill.style.width = `${value}%`;
      if (bar) bar.setAttribute("aria-valuenow", String(value));
    },
    label: (text) => {
      if (label) label.textContent = text;
    },
    finish: (failed) => {
      if (!fill) return;
      fill.style.width = "100%";
      fill.classList.add(
        failed ? "degoog-progress-fill--failed" : "degoog-progress-fill--done",
      );
    },
  };
};
