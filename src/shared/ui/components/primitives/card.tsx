import type { Child } from "../../tribute/types";

export interface CardProps {
  title?: Child;
  class?: string;
  children?: Child;
  [attribute: string]: unknown;
}

const CARD_CLASS = "degoog-panel degoog-card";

export const Card = ({ title, class: extra, children, ...rest }: CardProps): JSX.Element => (
  <div class={extra ? `${CARD_CLASS} ${extra}` : CARD_CLASS} {...rest}>
    {title ? <h3 class="degoog-panel--slot-title">{title}</h3> : null}
    {children}
  </div>
);
