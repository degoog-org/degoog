import { LoadingDots } from "./loading-dots";
import { SkeletonLine } from "./skeleton-line";

export interface LoadingProps {
  lines?: number;
  label?: string;
  class?: string;
}

const LOADING_CLASS = "degoog-loading";

const _lineLook = (index: number, lines: number): string =>
  index > 0 && index === lines - 1 ? "snippet-short" : "snippet";

export const Loading = ({
  lines = 0,
  label,
  class: extra,
}: LoadingProps): JSX.Element => (
  <div
    class={extra ? `${LOADING_CLASS} ${extra}` : LOADING_CLASS}
    role={label ? "status" : undefined}
    aria-label={label}
    aria-hidden={label ? undefined : "true"}
  >
    {lines > 0 ? (
      Array.from({ length: lines }, (_, i) => (
        <SkeletonLine variant={_lineLook(i, lines)} />
      ))
    ) : (
      <LoadingDots />
    )}
  </div>
);
