import type { Child } from "../../tribute/types";

export const CommandResult = ({
  extension,
  children,
}: {
  extension: string;
  children?: Child;
}): JSX.Element => (
  <div class="command-result" data-ext={extension}>{children}</div>
);
