export enum ImgColor {
  ANY = "any",
  BLACK = "black",
  BLUE = "blue",
  BROWN = "brown",
  GRAY = "gray",
  GREEN = "green",
  MONOCHROME = "monochrome",
  ORANGE = "orange",
  PINK = "pink",
  PURPLE = "purple",
  RED = "red",
  TEAL = "teal",
  TRANSPARENT = "transparent",
  WHITE = "white",
  YELLOW = "yellow",
}

export enum ImgSize {
  ANY = "any",
  LARGE = "large",
  MEDIUM = "medium",
  SMALL = "small",
  WALLPAPER = "wallpaper",
}

export enum ImgType {
  ANIMATED = "animated",
  ANY = "any",
  CLIPART = "clipart",
  LINEART = "lineart",
  PHOTO = "photo",
  TRANSPARENT = "transparent",
}

export enum ImgLayout {
  ANY = "any",
  SQUARE = "square",
  TALL = "tall",
  WIDE = "wide",
}

export enum ImgNsfw {
  ANY = "any",
  MODERATE = "moderate",
  OFF = "off",
  ON = "on",
}

export interface ImageFilter {
  color?: ImgColor;
  size?: ImgSize;
  type?: ImgType;
  layout?: ImgLayout;
  nsfw?: ImgNsfw;
}

export const IMG_COLOR_PARAM = "imgColor";
export const IMG_SIZE_PARAM = "imgSize";
export const IMG_TYPE_PARAM = "imgType";
export const IMG_LAYOUT_PARAM = "imgLayout";
export const SAFE_MODE_PARAM = "safeMode";
export const LEGACY_SAFE_MODE_PARAM = "imgNsfw";

const ANY_FILTER = "any";

const _isSet = (value: string | null | undefined): value is string =>
  !!value && value !== ANY_FILTER;

const _pick = <T extends string>(
  allowed: Record<string, T>,
  value: string | null | undefined,
): T | undefined =>
  _isSet(value) && (Object.values(allowed) as string[]).includes(value) ? (value as T) : undefined;

export const parseImageFilter = (
  color?: string | null,
  size?: string | null,
  type?: string | null,
  layout?: string | null,
  nsfw?: string | null,
): ImageFilter | undefined => {
  const picked: ImageFilter = {
    color: _pick(ImgColor, color),
    size: _pick(ImgSize, size),
    type: _pick(ImgType, type),
    layout: _pick(ImgLayout, layout),
    nsfw: _pick(ImgNsfw, nsfw),
  };
  const f = Object.fromEntries(
    Object.entries(picked).filter(([, value]) => value !== undefined),
  ) as ImageFilter;
  return Object.keys(f).length > 0 ? f : undefined;
};

export const readImageFilterParams = (
  read: (key: string) => string | null | undefined,
): ImageFilter | undefined =>
  parseImageFilter(
    read(IMG_COLOR_PARAM),
    read(IMG_SIZE_PARAM),
    read(IMG_TYPE_PARAM),
    read(IMG_LAYOUT_PARAM),
    read(SAFE_MODE_PARAM) ?? read(LEGACY_SAFE_MODE_PARAM),
  );

export const readImageFilter = (params: URLSearchParams): ImageFilter =>
  readImageFilterParams((key) => params.get(key)) ?? {};

export const imageFilterParams = (f: ImageFilter): Record<string, string> => {
  const r: Record<string, string> = {};
  if (_isSet(f.color)) r[IMG_COLOR_PARAM] = f.color;
  if (_isSet(f.size)) r[IMG_SIZE_PARAM] = f.size;
  if (_isSet(f.type)) r[IMG_TYPE_PARAM] = f.type;
  if (_isSet(f.layout)) r[IMG_LAYOUT_PARAM] = f.layout;
  if (_isSet(f.nsfw)) r[SAFE_MODE_PARAM] = f.nsfw;
  return r;
};
