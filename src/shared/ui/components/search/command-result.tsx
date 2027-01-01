import type { Child } from "../../tribute/types";

export const CommandResult = ({
  extension,
  wide,
  children,
}: {
  extension: string;
  wide?: boolean;
  children?: Child;
}): JSX.Element => (
  <div class="command-result" data-ext={extension} data-wide={wide === true}>
    {children}
  </div>
);
