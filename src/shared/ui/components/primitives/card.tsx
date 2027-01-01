import type { Child } from "../../tribute/types";

export interface CardProps {
  title?: Child;
  class?: string;
  children?: Child;
  [attribute: string]: unknown;
}

const CARD_CLASS = "degoog-panel degoog-panel--slot";

export const Card = ({ title, class: extra, children, ...rest }: CardProps): JSX.Element => (
  <div class={extra ? `${CARD_CLASS} ${extra}` : CARD_CLASS} {...rest}>
    {title ? <div class="degoog-panel--slot-title">{title}</div> : null}
    <div class="degoog-panel--slot-body degoog-panel--slot-body-padded">{children}</div>
  </div>
);
