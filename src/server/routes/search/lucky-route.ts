import type { Context, Hono } from "hono";
import { search } from "../../search";
import type { SearchType } from "../../types/search";
import { applyRateLimit } from "../../utils/security/rate-limit";
import { guardApiKey } from "../../utils/security/api-key-guard";
import { applyMergedDomainRules } from "../../search/domain-rules";
import { resolveSearchOverrides } from "../../search/overrides";
import { parseSearchParams } from "./parsers";
import { logger } from "../../utils/logger";
import { publicBodyLimit } from "../_guards";
import { apiDoc } from "../../utils/api-docs/api-doc";
import { LUCKY_QUERY } from "../../utils/api-docs/shapes/search";

const LUCKY_SEARCH_TYPE = "web" as SearchType;

const _feelLucky = async (
  c: Context,
  params: URLSearchParams,
): Promise<Response> => {
  const limitRes = await applyRateLimit(c);
  if (limitRes) return limitRes;
  const authRes = await guardApiKey(c, "apiKeySearchEnabled");
  if (authRes) return authRes;
  const { origQ, engines, timeFilter, lang, region, dateFrom, dateTo, imageFilter } =
    parseSearchParams(params);
  if (!origQ) return c.json({ error: "Missing query parameter 'q'" }, 400);

  const resolved = await resolveSearchOverrides(
    origQ,
    LUCKY_SEARCH_TYPE,
    lang,
    timeFilter,
  );
  const response = await search(
    resolved.query,
    engines,
    resolved.type,
    1,
    resolved.timeFilter,
    resolved.lang,
    dateFrom,
    dateTo,
    imageFilter,
    {},
    region,
  );
  const luckyResults = await applyMergedDomainRules(response.results);
  if (luckyResults.length > 0) return c.redirect(luckyResults[0].url);
  return c.json({ error: "No results found" }, 404);
};

const _formParams = async (c: Context): Promise<URLSearchParams | null> => {
  try {
    const form = await c.req.formData();
    const params = new URLSearchParams();
    for (const [key, value] of form.entries()) {
      if (typeof value === "string") params.set(key, value);
    }
    return params;
  } catch (err) {
    logger.debug("search", "invalid lucky form data", err);
    return null;
  }
};

export function registerLuckyRoute(router: Hono): void {
  router.get(
    "/api/lucky",
    apiDoc({ access: "api-key", query: LUCKY_QUERY, response: "redirect" }),
    (c) => _feelLucky(c, new URL(c.req.url).searchParams),
  );

  router.post(
    "/api/lucky",
    apiDoc({ access: "api-key", body: LUCKY_QUERY, bodyType: "form", response: "redirect" }),
    publicBodyLimit,
    async (c) => {
      const params = await _formParams(c);
      if (!params) return c.json({ error: "Invalid form data" }, 400);
      return _feelLucky(c, params);
    },
  );
}
