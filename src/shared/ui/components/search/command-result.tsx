import type { Child } from "../../tribute/types";

export const CommandResult = ({ children }: { children?: Child }): JSX.Element => (
  <div class="command-result">{children}</div>
);
