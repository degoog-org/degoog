import type { Child } from "../../tribute/types";

export const Empty = ({ children }: { children?: Child }): JSX.Element => (
  <div class="degoog-empty">{children}</div>
);
