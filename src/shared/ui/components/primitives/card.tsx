import { linkHref } from "../../../utils/url";
import type { Child, EventHandler } from "../../tribute/types";
import { Pattern } from "./pattern";

export interface CardProps {
  title?: Child;
  image?: Child;
  favicon?: string;
  pattern?: boolean | string;
  above?: Child;
  href?: string;
  onClick?: EventHandler;
  class?: string;
  children?: Child;
  [attribute: string]: unknown;
}

const LINK_CLASS = "degoog-card-link";
const CARD_CLASS = "degoog-panel degoog-card";
const SHORT_CLASS = "degoog-card--short";
const HIDE = "this.style.opacity = 0";
const SHOW = "this.style.opacity = 1";

const _plain = (value: unknown): string =>
  typeof value === "string" ? value : "";

const _seedOf = ({ pattern, href, title }: CardProps): string =>
  typeof pattern === "string" ? pattern : [href, title].map(_plain).join("\n");

export const Card = (props: CardProps): JSX.Element => {
  const {
    title,
    image,
    favicon,
    pattern,
    above,
    href,
    onClick,
    class: extra,
    children,
    ...rest
  } = props;
  if ((href || onClick) && !title) {
    throw new TypeError(
      `Card: ${href ? "href" : "onClick"} needs a title, because the title is what you press`,
    );
  }
  const isShort =
    children === undefined || children === null || children === false;
  const classes = [CARD_CLASS, isShort && SHORT_CLASS, extra]
    .filter(Boolean)
    .join(" ");
  const isAddress = typeof image === "string" && image !== "";
  const hasPattern = Boolean(pattern) && (isAddress || !image);
  return (
    <div class={classes} {...rest}>
      {"image" in props || favicon || pattern ? (
        <div class="degoog-card-picture">
          {hasPattern ? <Pattern seed={_seedOf(props)} /> : null}
          {isAddress ? (
            <img
              class="degoog-card-photo"
              src={image}
              alt=""
              loading="lazy"
              onerror={HIDE}
              onload={SHOW}
            />
          ) : (
            image ||
            (favicon && !pattern ? (
              <img
                class="degoog-card-favicon"
                src={favicon}
                alt=""
                loading="lazy"
                onerror={HIDE}
                onload={SHOW}
              />
            ) : null)
          )}
        </div>
      ) : null}
      {above ? <small class="degoog-card-above">{above}</small> : null}
      {title ? (
        <h3 class="degoog-panel--slot-title">
          {href ? (
            <a
              class={LINK_CLASS}
              href={linkHref(href)}
              target="_blank"
              rel="noopener noreferrer"
              onClick={onClick}
            >
              {title}
            </a>
          ) : onClick ? (
            <button class={LINK_CLASS} type="button" onClick={onClick}>
              {title}
            </button>
          ) : (
            title
          )}
        </h3>
      ) : null}
      {children}
    </div>
  );
};
