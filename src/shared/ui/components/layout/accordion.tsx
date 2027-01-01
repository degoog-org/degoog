import { Chevron } from "./chevron";
import type { Child } from "../../tribute/types";

export interface AccordionProps {
  title: Child;
  open?: boolean;
  class?: string;
  children?: Child;
}

const ACCORDION_CLASS = "degoog-accordion";

export const Accordion = ({
  title,
  open,
  class: extra,
  children,
}: AccordionProps): JSX.Element => (
  <details
    class={extra ? `${ACCORDION_CLASS} ${extra}` : ACCORDION_CLASS}
    open={open}
  >
    <summary class="degoog-accordion-toggle">
      {title}
      <Chevron />
    </summary>
    <div class="degoog-accordion-body">{children}</div>
  </details>
);
