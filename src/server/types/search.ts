import type { EnginePagination, SearchResult } from "../../shared/search-types";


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

export type DefaultEngines = Record<string, boolean | Record<string, boolean>>;

export interface SearchBody {
  query: string;
  engines: string[];
  bangs?: string[];
  type?: string;
  page?: number;
  time?: string;
  dateFrom?: string;
  dateTo?: string;
  lang?: string;
  region?: string;
  imgColor?: string;
  imgSize?: string;
  imgType?: string;
  imgLayout?: string;
  format?: string;
  safeMode?: string;
  /** @deprecated use safeMode; still read for old bookmarks/clients. */
  imgNsfw?: string;
  image?: string;
  imageQuery?: string;
}

export interface RetryPostBody extends SearchBody {
  engine: string;
}

export interface SuggestPostBody {
  query: string;
}

export interface SearchParams {
  query: string;
  engines: EngineConfig;
  searchType: SearchType;
  page: number;
  timeFilter: TimeFilter;
  lang: string;
  region: string;
  dateFrom: string;
  dateTo: string;
  imageFilter?: ImageFilter;
  image?: SearchImage;
  imageQuery?: string;
}

export interface SearchImage {
  bytes: Uint8Array<ArrayBuffer>;
  mime: string;
  base64: string;
  hash: string;
}

export type SearchType = string;

export const TIME_FILTERS = ["any", "hour", "day", "week", "month", "year", "custom"] as const;

export type TimeFilter = (typeof TIME_FILTERS)[number];
export type EngineConfig = Record<string, boolean>;

type EngineFetch = (
  url: string,
  options?: {
    method?: string;
    headers?: Record<string, string>;
    body?: string | Uint8Array<ArrayBuffer>;
    redirect?: RequestRedirect;
    signal?: AbortSignal;
  },
) => Promise<Response>;

export interface EngineContext {
  fetch: EngineFetch;
  searchType?: SearchType;
  lang?: string;
  region?: string;
  dateFrom?: string;
  dateTo?: string;
  buildAcceptLanguage?: () => string;
  userAgent?: () => string;
  extractImageUrl?: (
    $el: unknown,
    baseUrl?: string,
    selectors?: string[],
  ) => string;
  signProxyUrl?: (url: string) => string;
  apiBase?: string;
  routeUrl?: (path: string) => string;
  imageFilter?: ImageFilter;
  image?: SearchImage;
  sentinel?: (
    response: { ok: boolean; status: number },
    engineName?: string,
  ) => void;
  engineError?: (
    status: string,
    message: string,
    opts?: { httpStatus?: number; engine?: string },
  ) => Error;
  pagination?: (info: EnginePagination) => void;
  carry?: (data: Record<string, string>) => void;
  carried?: Readonly<Record<string, string>>;
  signal?: AbortSignal;
  emit?: (results: SearchResult[], progress?: { expected?: number }) => void;
}
