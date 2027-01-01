import type { Child } from "../../tribute/types";

export interface GridProps {
  columns?: number;
  scroll?: boolean;
  label?: string;
  class?: string;
  children?: Child;
}

const DEFAULT_COLUMNS = 2;
const SCROLL_CLASS = "degoog-strip degoog-scrollbar";

export const Grid = ({
  columns = DEFAULT_COLUMNS,
  scroll = false,
  label,
  class: extra,
  children,
}: GridProps): JSX.Element => {
  const classes = (base: string): string => (extra ? `${base} ${extra}` : base);
  return scroll ? (
    <div class={classes(SCROLL_CLASS)} role="region" aria-label={label} tabindex="0">
      <div>{children}</div>
    </div>
  ) : (
    <div class={classes("degoog-columns")} style={`--columns: ${columns}`}>{children}</div>
  );
};
