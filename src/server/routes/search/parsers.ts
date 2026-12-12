import type { Context } from "hono";
import { getDefaultEngineConfig } from "../../extensions/engines/catalog";
import { listEngineIds } from "../../extensions/engines/loader";
import type {
  EngineConfig,
  SearchBody,
  SearchParams,
  SearchType,
  TimeFilter,
} from "../../types/search";
import { sanePage } from "../../search/page-counter";
import { parseImageQuery, parseSearchImage } from "../../search/search-image";
import { normalizeRegion, REGION_PARAM } from "../../../shared/region";
import {
  parseImageFilter,
  readImageFilterParams,
} from "../../../shared/image-filter";

const _parseEnginesFromBody = (enabledList?: string[]): EngineConfig => {
  if (!enabledList) return getDefaultEngineConfig();
  const enabledSet = new Set(enabledList);
  const engines: EngineConfig = {};
  for (const id of listEngineIds()) {
    engines[id] = enabledSet.has(id);
  }
  return engines;
};

const _parseEngineConfig = (query: URLSearchParams): EngineConfig => {
  const defaults = getDefaultEngineConfig();
  const config: EngineConfig = {};
  for (const id of listEngineIds()) {
    const raw = query.get(id);
    config[id] = raw === null ? !!defaults[id] : raw !== "false";
  }
  return config;
};

type ParsedSearchRequest = Omit<SearchParams, "query"> & { origQ: string };

const _parseSearchFields = (
  read: (key: string) => string | null | undefined,
  engines: EngineConfig,
): ParsedSearchRequest => ({
  origQ: read("q") ?? "",
  engines,
  searchType: (read("type") || "web") as SearchType,
  page: sanePage(read("page")),
  timeFilter: (read("time") || "any") as TimeFilter,
  lang: read("lang") || "",
  region: normalizeRegion(read(REGION_PARAM)),
  dateFrom: read("dateFrom") || "",
  dateTo: read("dateTo") || "",
  imageFilter: readImageFilterParams(read),
});

export const parseSearchRequest = (c: Context): ParsedSearchRequest =>
  _parseSearchFields(
    (key) => c.req.query(key),
    _parseEngineConfig(new URL(c.req.url).searchParams),
  );

export const parseSearchParams = (params: URLSearchParams): ParsedSearchRequest =>
  _parseSearchFields((key) => params.get(key), _parseEngineConfig(params));

export const parseSearchForm = (form: FormData): ParsedSearchRequest =>
  _parseSearchFields((key) => {
    const value = form.get(key);
    return typeof value === "string" ? value : null;
  }, _parseEnginesFromBody(undefined));

export const parseSearchBody = (body: SearchBody): Omit<SearchParams, "query"> => ({
  engines: _parseEnginesFromBody(body.engines),
  searchType: (body.type || "web") as SearchType,
  page: sanePage(body.page),
  timeFilter: (body.time || "any") as TimeFilter,
  lang: body.lang || "",
  region: normalizeRegion(body.region),
  dateFrom: body.dateFrom || "",
  dateTo: body.dateTo || "",
  imageFilter: parseImageFilter(body.imgColor, body.imgSize, body.imgType, body.imgLayout, body.safeMode ?? body.imgNsfw),
  image: parseSearchImage(body.image),
  imageQuery: parseImageQuery(body.imageQuery),
});
