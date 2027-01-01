import { isOtherSite } from "../../../utils/other-site";
import { warnOnce } from "../../../utils/warn-once";
import type { Child } from "../../tribute/types";
import { Icon } from "./icon";

export interface ImageProps {
  src?: string | null;
  alt?: string;
  width?: number;
  height?: number;
  fallback?: Child;
  class?: string;
  [attribute: string]: unknown;
}

const IMAGE_CLASS = "degoog-image";
const FAILED = "this.dataset.failed = ''";
const LOADED = "delete this.dataset.failed";
const UNSIGNED = "Image: a picture from another site is left out in the browser. Sign its address on the server with ctx.signProxyUrl";

const _pixels = (size: unknown): number => Math.max(0, Number(size) || 0);

const _style = (width: number, height: number): string | undefined => {
  if (width && height) return `width: ${width}px; aspect-ratio: ${width} / ${height}`;
  if (width) return `width: ${width}px`;
  return height ? `height: ${height}px` : undefined;
};

const _safe = (src: ImageProps["src"]): string | undefined => {
  if (!src || !isOtherSite(src)) return src || undefined;
  warnOnce(UNSIGNED);
  return undefined;
};

export const Image = ({ src, alt = "", width, height, fallback, class: extra, ...rest }: ImageProps): JSX.Element => {
  const address = _safe(src);
  return (
    <span
      class={extra ? `${IMAGE_CLASS} ${extra}` : IMAGE_CLASS}
      style={_style(_pixels(width), _pixels(height))}
      {...rest}
    >
      {address ? <img src={address} alt={alt} loading="lazy" onerror={FAILED} onload={LOADED} /> : null}
      <span>{fallback ?? <Icon name="image" label={alt} />}</span>
    </span>
  );
};
