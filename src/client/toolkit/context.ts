import { extensionFile, extensionRoutes } from "../../shared/extension-address";
import {
  SEARCH_BAR_ACTION_EVENT,
  searchButtonId,
  type SearchBarActionClick,
} from "../../shared/search-bar-action";
import { ago, type Moment } from "../../shared/utils/ago";
import { isOwnBlock } from "../../shared/own-words";
import {
  SEARCH_START_EVENT,
  type SearchStart,
} from "../../shared/search-start";
import { isUnsafeAddress } from "../../shared/utils/unsafe-address";
import { showFor, type Show } from "./show";

const JSON_TYPE = { "Content-Type": "application/json" };

type RouteQuery = Record<string, string | number | boolean | null | undefined>;

export interface PageSearch {
  query: string;
  type: string;
  redirect: (url: string) => void;
}

export type SearchButtonClick = Pick<SearchBarActionClick, "input" | "button">;

export interface PageContext {
  onSearch: (listener: (search: PageSearch) => void) => void;
  onSearchButton: (
    id: string,
    listener: (click: SearchButtonClick) => void,
  ) => void;
  show: Show;
  api: <T = unknown>(path: string, query?: RouteQuery) => Promise<T>;
  post: <T = unknown>(path: string, body?: unknown) => Promise<T>;
  routeUrl: (path?: string) => string;
  file: (name: string) => string;
  ago: (date: Moment) => string;
  t: (key: string, vars?: Record<string, string>) => string;
}

export interface ExtensionSource {
  base: string;
  folder: string;
  namespace: string;
}

const _search = (event: CustomEvent<SearchStart>): PageSearch => {
  const { query, type, replace } = event.detail;
  return {
    query,
    type,
    redirect: (url) => {
      const { href } = new URL(url, location.href);
      if (isUnsafeAddress(href))
        throw new TypeError(
          "redirect() takes web addresses and links to other apps, and no scripts or files",
        );
      event.preventDefault();
      if (replace) location.replace(href);
      else location.assign(href);
    },
  };
};

const _asText = (query: RouteQuery): string => {
  const given = Object.entries(query).filter(
    ([, value]) => value !== undefined && value !== null,
  );
  return String(
    new URLSearchParams(given.map(([key, value]) => [key, String(value)])),
  );
};

const _wordsOf =
  ({ folder, namespace }: ExtensionSource): PageContext["t"] =>
  (key, vars) => {
    const say = window.scopedT(namespace);
    const text = say(key, vars);
    const [block, ...rest] = key.split(".");
    if (text !== key || !isOwnBlock(block, folder)) return text;
    const short = rest.join(".");
    const found = say(short, vars);
    return found === short ? key : found;
  };

export const browserContext = (
  source: ExtensionSource,
  signal?: AbortSignal,
): PageContext => {
  const { base, folder } = source;
  const routeUrl = (path = ""): string =>
    `${extensionRoutes(base, folder)}/${path.replace(/^\/+/, "")}`;
  const ask = async <T>(
    path: string,
    url: string,
    init: RequestInit,
  ): Promise<T> => {
    const response = await fetch(url, { ...init, signal });
    if (!response.ok)
      throw new Error(
        `${folder}: the route ${path} answered ${response.status}`,
      );
    const text = await response.text();
    return (text ? JSON.parse(text) : null) as T;
  };
  return {
    routeUrl,
    file: (name) => extensionFile(base, folder, name),
    api: (path, query = {}) =>
      ask(path, `${routeUrl(path)}?${_asText(query)}`, {}),
    post: (path, body = {}) =>
      ask(path, routeUrl(path), {
        method: "POST",
        headers: JSON_TYPE,
        body: JSON.stringify(body),
      }),
    onSearch: (listener) =>
      window.addEventListener(
        SEARCH_START_EVENT,
        (event) => {
          if (!event.defaultPrevented)
            listener(_search(event as CustomEvent<SearchStart>));
        },
        { signal },
      ),
    onSearchButton: (id, listener) =>
      window.addEventListener(
        SEARCH_BAR_ACTION_EVENT,
        (event) => {
          const { actionId, input, button } = (
            event as CustomEvent<SearchBarActionClick>
          ).detail;
          if (actionId === searchButtonId(folder, id))
            listener({ input, button });
        },
        { signal },
      ),
    show: showFor(source, signal),
    ago: (date) => ago(date, document.documentElement.lang),
    t: _wordsOf(source),
  };
};
