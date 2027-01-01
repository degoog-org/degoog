import { isOtherSite } from "../../../utils/other-site";
import { initialOf } from "../../../utils/initial";
import { warnOnce } from "../../../utils/warn-once";
import type { Child } from "../../tribute/types";
import { Icon } from "./icon";

export interface ImageProps {
  src?: string | null;
  alt?: string;
  width?: number;
  height?: number;
  round?: boolean;
  fallback?: Child;
  class?: string;
  [attribute: string]: unknown;
}

const IMAGE_CLASS = "degoog-image";
const ROUND_CLASS = `${IMAGE_CLASS} ${IMAGE_CLASS}--round`;
const FAILED = "this.dataset.failed = ''";
const LOADED = "delete this.dataset.failed";
const UNSIGNED =
  "Image: a picture from another site is left out in the browser. Sign its address on the server with ctx.signProxyUrl";

const _pixels = (size: unknown): number => Math.max(0, Number(size) || 0);

const _style = (width: number, height: number): string | undefined => {
  if (width && height)
    return `width: ${width}px; aspect-ratio: ${width} / ${height}`;
  if (width) return `width: ${width}px`;
  return height ? `height: ${height}px` : undefined;
};

const _safe = (src: ImageProps["src"]): string | undefined => {
  if (!src || !isOtherSite(src)) return src || undefined;
  warnOnce(UNSIGNED);
  return undefined;
};

const _Stand = ({
  alt,
  round,
}: {
  alt: string;
  round?: boolean;
}): JSX.Element => {
  const initial = round ? initialOf(alt) : "";
  if (initial)
    return (
      <b role="img" aria-label={alt}>
        {initial}
      </b>
    );
  return <Icon name={round ? "user" : "image"} label={alt} />;
};

export const Image = ({
  src,
  alt = "",
  width,
  height,
  round,
  fallback,
  class: extra,
  ...rest
}: ImageProps): JSX.Element => {
  const address = _safe(src);
  const base = round ? ROUND_CLASS : IMAGE_CLASS;
  return (
    <span
      class={extra ? `${base} ${extra}` : base}
      style={_style(
        _pixels(width),
        _pixels(height ?? (round ? width : undefined)),
      )}
      {...rest}
    >
      {address ? (
        <img
          src={address}
          alt={alt}
          loading="lazy"
          onerror={FAILED}
          onload={LOADED}
        />
      ) : null}
      <span>{fallback ?? <_Stand alt={alt} round={round} />}</span>
    </span>
  );
};
