import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { getBasePath } from "../utils/net/base-url";
import { logger } from "../utils/logger";
import { REGION_PARAM } from "../../shared/region";
import {
  DEFAULT_SEARCH_TYPE,
  isTabType,
  resolveBuiltinSearchType,
  toEngineTabType,
} from "../../shared/search-types";
import {
  POST_SEARCH_COOKIE,
  POST_SEARCH_OFF,
  POST_SEARCH_ON,
} from "../../shared/settings/post-search";
import { POST_METHOD_ENABLED } from "../../shared/settings/sync";
import { asBoolean } from "../utils/settings/plugin-settings";
import { getInstanceSettings } from "../utils/settings/server-settings";
import { readSyncedDefaults } from "../utils/settings/synced-settings";

const BASE_PATH = getBasePath();

export const NOJS_SEGMENT = "/nojs";
export const RETRY_PARAM = "retry";

const MAX_LOGGED_PATH = 120;

export interface NojsQuery {
  q: string;
  type?: string;
  page?: number;
  time?: string;
  lang?: string;
  region?: string;
  dateFrom?: string;
  dateTo?: string;
}

let strippedPrefixWarned = false;

const _safePath = (path: string): string =>
  path.replace(/[\x00-\x1f\x7f]/g, "").slice(0, MAX_LOGGED_PATH);

const _warnStrippedPrefix = (path: string, mounted: string): void => {
  if (strippedPrefixWarned) return;
  strippedPrefixWarned = true;
  logger.warn(
    "nojs",
    `a no-JS page was rendered for "${_safePath(path)}", which is not under "${mounted}". ` +
      `Every link on that page now points at the full JavaScript app, so visitors look like they are being bounced off the no-JS page. ` +
      `The usual cause is a reverse proxy stripping the "${NOJS_SEGMENT}" prefix, such as "proxy_pass http://host:port/nojs/". Pass the original path through unchanged instead.`,
  );
};

const nojsPrefix = (c: Context): string => {
  const mounted = `${BASE_PATH}${NOJS_SEGMENT}`;
  const path = c.req.path;
  if (path === mounted || path.startsWith(`${mounted}/`)) return mounted;
  _warnStrippedPrefix(path, mounted);
  return BASE_PATH;
};

export const nojsHome = (c: Context): string => nojsPrefix(c) || "/";

export const nojsSearchAction = (c: Context): string =>
  `${nojsPrefix(c)}/search`;

export const searchParams = (query: NojsQuery): URLSearchParams => {
  const params = new URLSearchParams({ q: query.q });
  if (query.type) params.set("type", query.type);
  if (query.page && query.page > 1) params.set("page", String(query.page));
  if (query.time && query.time !== "any") params.set("time", query.time);
  if (query.lang) params.set("lang", query.lang);
  if (query.region) params.set(REGION_PARAM, query.region);
  if (query.dateFrom) params.set("dateFrom", query.dateFrom);
  if (query.dateTo) params.set("dateTo", query.dateTo);
  return params;
};

export const searchHref = (c: Context, query: NojsQuery): string =>
  `${nojsSearchAction(c)}?${searchParams(query).toString()}`;

export const retryHref = (
  c: Context,
  query: NojsQuery,
  engine: string,
): string => {
  const params = searchParams(query);
  params.set(RETRY_PARAM, engine);
  return `${nojsSearchAction(c)}?${params.toString()}`;
};

export const fullAppHref = (): string => `${BASE_PATH}/` || "/";

export const nojsTwinHref = (requestUrl: string): string => {
  const params = new URL(requestUrl).searchParams;
  const type = params.get("type");
  if (type && type !== DEFAULT_SEARCH_TYPE && !isTabType(type))
    params.set("type", toEngineTabType(resolveBuiltinSearchType(type)));
  const mounted = `${BASE_PATH}${NOJS_SEGMENT}`;
  return params.get("q")?.trim() ? `${mounted}/search?${params}` : mounted;
};

export const nojsPostsSearches = async (c: Context): Promise<boolean> => {
  const picked = getCookie(c, POST_SEARCH_COOKIE);
  if (picked === POST_SEARCH_ON) return true;
  if (picked === POST_SEARCH_OFF) return false;
  const shared = (await readSyncedDefaults())[POST_METHOD_ENABLED];
  if (typeof shared === "boolean") return shared;
  return asBoolean((await getInstanceSettings()).postMethodEnabled);
};

export const nojsFormMethod = async (c: Context): Promise<string> =>
  (await nojsPostsSearches(c)) ? "post" : "get";
