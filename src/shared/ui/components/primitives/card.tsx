import { linkHref } from "../../../utils/url";
import type { Child } from "../../tribute/types";

export interface CardProps {
  title?: Child;
  image?: Child;
  favicon?: string;
  above?: Child;
  href?: string;
  class?: string;
  children?: Child;
  [attribute: string]: unknown;
}

const CARD_CLASS = "degoog-panel degoog-card";
const SHORT_CLASS = "degoog-card--short";
const HIDE = "this.style.opacity = 0";
const SHOW = "this.style.opacity = 1";

export const Card = (props: CardProps): JSX.Element => {
  const { title, image, favicon, above, href, class: extra, children, ...rest } = props;
  if (href && !title) throw new TypeError("Card: href needs a title, because the title is the link");
  const isShort = children === undefined || children === null || children === false;
  const classes = [CARD_CLASS, isShort && SHORT_CLASS, extra].filter(Boolean).join(" ");
  const isAddress = typeof image === "string" && image !== "";
  return (
    <div class={classes} {...rest}>
      {"image" in props || favicon ? (
        <div class="degoog-card-picture">
          {isAddress ? (
            <img class="degoog-card-photo" src={image} alt="" loading="lazy" onerror={HIDE} onload={SHOW} />
          ) : image || (favicon ? (
            <img class="degoog-card-favicon" src={favicon} alt="" loading="lazy" onerror={HIDE} onload={SHOW} />
          ) : null)}
        </div>
      ) : null}
      {above ? <small class="degoog-card-above">{above}</small> : null}
      {title ? (
        <h3 class="degoog-panel--slot-title">
          {href ? (
            <a class="degoog-card-link" href={linkHref(href)} target="_blank" rel="noopener noreferrer">{title}</a>
          ) : title}
        </h3>
      ) : null}
      {children}
    </div>
  );
};
