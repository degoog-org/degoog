import { Hono } from "hono";
import { getClientIp } from "../../utils/net/request";
import { checkRateLimit, rateLimitOptionsFrom } from "../../utils/security/rate-limit";
import { getInstanceSettings } from "../../utils/settings/server-settings";
import { apiDoc } from "../../utils/api-docs/api-doc";
import { RATE_LIMIT_RESPONSE } from "../../utils/api-docs/shapes/misc";

const router = new Hono();

router.get(
  "/api/rate-limit/test",
  apiDoc({ access: "public", response: "json", responseSchema: RATE_LIMIT_RESPONSE }),
  async (c) => {
    if (process.env.LOG_LEVEL !== "debug") return c.notFound();

    const settings = await getInstanceSettings();
    const opts = rateLimitOptionsFrom(settings);
    if (opts.rateLimitEnabled !== "true") {
      return c.json({ rateLimitEnabled: false });
    }
    const ip = getClientIp(c) ?? "unknown";
    const result = checkRateLimit(ip, opts);
    if (!result.allowed && result.retryAfterSec !== undefined) {
      return c.json(
        { allowed: false, retryAfterSec: result.retryAfterSec },
        429,
        { "Retry-After": String(result.retryAfterSec) },
      );
    }
    return c.json({ allowed: true });
  },
);

export default router;
