import { percentOf } from "../../../utils/percent";
import type { Child } from "../../tribute/types";
import { ProgressBar } from "./progress-bar";

export interface ProgressProps {
  label: string;
  value?: number;
  max?: number;
  class?: string;
  children?: Child;
}

const PROGRESS_CLASS = "degoog-progress-block";
const DEFAULT_MAX = 100;

export const Progress = ({
  label,
  value = 0,
  max = DEFAULT_MAX,
  class: extra,
  children,
}: ProgressProps): JSX.Element => (
  <div class={extra ? `${PROGRESS_CLASS} ${extra}` : PROGRESS_CLASS}>
    <ProgressBar label={label} percent={percentOf(value, max)}>
      <span aria-hidden="true">{label}</span>
      <span>{children}</span>
    </ProgressBar>
  </div>
);
