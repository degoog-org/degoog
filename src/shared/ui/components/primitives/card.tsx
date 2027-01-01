import { linkHref } from "../../../utils/url";
import type { Child } from "../../tribute/types";

export interface CardProps {
  title?: Child;
  image?: Child;
  href?: string;
  class?: string;
  children?: Child;
  [attribute: string]: unknown;
}

const CARD_CLASS = "degoog-panel degoog-card";
const HIDE = "this.style.opacity = 0";
const SHOW = "this.style.opacity = 1";

export const Card = (props: CardProps): JSX.Element => {
  const { title, image, href, class: extra, children, ...rest } = props;
  if (href && !title) throw new TypeError("Card: href needs a title, because the title is the link");
  const isAddress = typeof image === "string" && image !== "";
  return (
    <div class={extra ? `${CARD_CLASS} ${extra}` : CARD_CLASS} {...rest}>
      {"image" in props ? (
        <div class="degoog-card-picture">
          {isAddress ? (
            <img class="degoog-card-photo" src={image} alt="" loading="lazy" onerror={HIDE} onload={SHOW} />
          ) : image}
        </div>
      ) : null}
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
