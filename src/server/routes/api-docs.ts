import { Hono } from "hono";
import { API_DOCS_ROUTE } from "../../shared/api-doc";
import { apiDoc } from "../utils/api-docs/api-doc";
import { buildPublicApiCatalogue, catalogueResponse } from "../utils/api-docs/catalogue";
import { guardApiKey } from "../utils/security/api-key-guard";
import { applyRateLimit } from "../utils/security/rate-limit";

const router = new Hono();

router.get(API_DOCS_ROUTE, apiDoc({ access: "api-key", response: "json" }), async (c) => {
  const limitRes = await applyRateLimit(c);
  if (limitRes) return limitRes;
  const authRes = await guardApiKey(c, "apiKeySearchEnabled");
  if (authRes) return authRes;
  return catalogueResponse(c, buildPublicApiCatalogue);
});

export default router;
