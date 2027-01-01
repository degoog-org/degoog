import { Card } from "../primitives/card";
import type { Child } from "../../tribute/types";

export interface GridProps {
  columns?: number;
  min?: string;
  scroll?: boolean | "desktop";
  waiting?: number;
  label?: string;
  class?: string;
  children?: Child;
}

const DEFAULT_COLUMNS = 2;
const SCROLL_CLASS = "degoog-strip degoog-scrollbar";

const WaitingCard = (): JSX.Element => (
  <Card class="degoog-card--waiting" image={null} aria-hidden="true">
    <small />
    <span />
  </Card>
);

export const Grid = ({
  columns = DEFAULT_COLUMNS,
  min,
  scroll = false,
  waiting = 0,
  label,
  class: extra,
  children,
}: GridProps): JSX.Element => {
  const classes = (base: string): string => (extra ? `${base} ${extra}` : base);
  const scrollClass = scroll === "desktop" ? `${SCROLL_CLASS} degoog-strip--desktop` : SCROLL_CLASS;
  const isWaiting = waiting > 0 && (children === undefined || children === null);
  const content = isWaiting ? Array.from({ length: waiting }, () => <WaitingCard />) : children;
  const busy = isWaiting ? "true" : undefined;
  return scroll ? (
    <div class={classes(scrollClass)} role="region" aria-label={label} aria-busy={busy} tabindex="0">
      <div>{content}</div>
    </div>
  ) : (
    <div class={classes("degoog-columns")} style={`--columns: ${columns}${min ? `; --column-min: ${min}` : ""}`} aria-busy={busy}>{content}</div>
  );
};
