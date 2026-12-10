import { Hono } from "hono";
import { readObjectBody } from "../../utils/net/hono";
import type { SuggestPostBody } from "../../types/search";
import { guardApiKey } from "../../utils/security/api-key-guard";
import { asBoolean, asString } from "../../utils/settings/plugin-settings";
import { checkRateLimit } from "../../utils/security/rate-limit";
import { getClientIp } from "../../utils/net/request";
import { getSuggestionsFromProviders } from "../../extensions/autocomplete/registry";
import { getInstanceSettings } from "../../utils/settings/server-settings";
import { publicBodyLimit } from "../_guards";
import { apiDoc } from "../../utils/api-docs/api-doc";
import {
  OPENSEARCH_SUGGESTIONS,
  SUGGESTIONS,
  SUGGEST_BODY,
  SUGGEST_QUERY,
} from "../../utils/api-docs/shapes/search";

const SUGGEST_LIMIT_PREFIX = "suggest:";
const OPENSEARCH_SUGGEST_HEADERS = {
  "Content-Type": "application/x-suggestions+json",
};

async function _applySuggestRateLimit(c: Parameters<typeof getClientIp>[0]) {
  const settings = await getInstanceSettings();
  if (!asBoolean(settings.rateLimitSuggestEnabled)) return null;
  const ip = getClientIp(c) ?? "unknown";
  const opts = {
    rateLimitEnabled: "true",
    rateLimitBurstWindow:
      asString(settings.rateLimitSuggestBurstWindow) || "20",
    rateLimitBurstMax: asString(settings.rateLimitSuggestBurstMax) || "60",
    rateLimitLongWindow: asString(settings.rateLimitSuggestLongWindow) || "60",
    rateLimitLongMax: asString(settings.rateLimitSuggestLongMax) || "120",
  };
  const result = checkRateLimit(`${SUGGEST_LIMIT_PREFIX}${ip}`, opts);
  if (!result.allowed && result.retryAfterSec !== undefined) {
    return (
      c as Parameters<typeof getClientIp>[0] & {
        json: (
          body: unknown,
          status: number,
          headers: Record<string, string>,
        ) => Response;
      }
    ).json({ error: "Too many requests" }, 429, {
      "Retry-After": String(result.retryAfterSec),
    });
  }
  return null;
}

const router = new Hono();

router.get(
  "/api/suggest",
  apiDoc({
    access: "api-key",
    query: SUGGEST_QUERY,
    response: "json",
    responseSchema: SUGGESTIONS,
  }),
  async (c) => {
    const limitRes = await _applySuggestRateLimit(c);
    if (limitRes) return limitRes;
    const authRes = await guardApiKey(c, "apiKeySuggestEnabled");
    if (authRes) return authRes;
    const query = c.req.query("q") ?? "";
    if (!query.trim()) return c.json([]);
    return c.json(await getSuggestionsFromProviders(query));
  },
);

router.post(
  "/api/suggest",
  apiDoc({ access: "api-key", body: SUGGEST_BODY, response: "json", responseSchema: SUGGESTIONS }),
  publicBodyLimit,
  async (c) => {
    const limitRes = await _applySuggestRateLimit(c);
    if (limitRes) return limitRes;
    const authRes = await guardApiKey(c, "apiKeySuggestEnabled");
    if (authRes) return authRes;
    const body = await readObjectBody<SuggestPostBody>(c);
    if (!body) return c.json({ error: "Invalid JSON" }, 400);
    const query = body.query ?? "";
    if (!query.trim()) return c.json([]);
    return c.json(await getSuggestionsFromProviders(query));
  },
);

router.get(
  "/api/suggest/opensearch",
  apiDoc({
    access: "api-key",
    query: SUGGEST_QUERY,
    response: "json",
    responseSchema: OPENSEARCH_SUGGESTIONS,
  }),
  async (c) => {
    const limitRes = await _applySuggestRateLimit(c);
    if (limitRes) return limitRes;
    const authRes = await guardApiKey(c, "apiKeySuggestEnabled");
    if (authRes) return authRes;
    const query = c.req.query("q") ?? "";
    if (!query.trim()) {
      return c.json([query, []], 200, OPENSEARCH_SUGGEST_HEADERS);
    }
    const results = await getSuggestionsFromProviders(query);
    return c.json(
      [query, results.map((r) => r.text)],
      200,
      OPENSEARCH_SUGGEST_HEADERS,
    );
  },
);

export default router;
