import type { Child } from "../../tribute/types";

export interface ProgressBarProps {
  label?: string;
  percent?: number;
  children?: Child;
}

export const ProgressBar = ({
  label,
  percent = 0,
  children,
}: ProgressBarProps): JSX.Element => (
  <>
    <div
      class="degoog-progress"
      role="progressbar"
      aria-label={label}
      aria-valuemin="0"
      aria-valuemax="100"
      aria-valuenow={percent}
    >
      <div
        class="degoog-progress-fill"
        style={percent > 0 ? `width: ${percent}%` : undefined}
      ></div>
    </div>
    <span class="degoog-progress-label">{children}</span>
  </>
);
