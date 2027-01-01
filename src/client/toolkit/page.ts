import { SEARCH_START_EVENT, type SearchStart } from "../../shared/search-start";

const WEB_PROTOCOL = /^https?:$/;

export interface PageSearch {
  query: string;
  type: string;
  redirect: (url: string) => void;
}

export interface PageContext {
  onSearch: (listener: (search: PageSearch) => void) => void;
  routeUrl: (path?: string) => string;
  t: (key: string, vars?: Record<string, string>) => string;
}

export interface PageSource {
  routes: string;
  namespace: string;
}

const _search = (event: CustomEvent<SearchStart>): PageSearch => {
  const { query, type, replace } = event.detail;
  return {
    query,
    type,
    redirect: (url) => {
      const { href, protocol } = new URL(url, location.href);
      if (!WEB_PROTOCOL.test(protocol)) throw new TypeError("redirect() only takes http and https addresses");
      event.preventDefault();
      if (replace) location.replace(href);
      else location.assign(href);
    },
  };
};

function _onSearch(listener: (search: PageSearch) => void): void {
  window.addEventListener(SEARCH_START_EVENT, (event) => {
    if (!event.defaultPrevented) listener(_search(event as CustomEvent<SearchStart>));
  });
}

export function startPage(run: (ctx: PageContext) => void, { routes, namespace }: PageSource): void {
  run({
    onSearch: _onSearch,
    routeUrl: (path = "") => `${routes}/${path.replace(/^\/+/, "")}`,
    t: (key, vars) => window.scopedT(namespace)(key, vars),
  });
}
