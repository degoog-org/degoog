/**
 * @fccview here
 * I couldn't decide on one, so I added them all :shrug:
 */

import { Hono } from "hono";
import pkg from "../../../package.json";
import { applyRateLimit } from "../utils/security/rate-limit";
import { apiDoc } from "../utils/api-docs/api-doc";
import { VERSION_RESPONSE } from "../utils/api-docs/shapes/misc";

let _ready = false;

export const markReady = (): void => {
  _ready = true;
};

const router = new Hono();

router.get("/healthz", async (c) => {
  const limitRes = await applyRateLimit(c);
  if (limitRes) return limitRes;
  return c.json({ ok: true });
});

router.get("/health", async (c) => {
  const limitRes = await applyRateLimit(c);
  if (limitRes) return limitRes;
  return c.json({ ok: true });
});

router.get("/readyz", async (c) => {
  const limitRes = await applyRateLimit(c);
  if (limitRes) return limitRes;
  return _ready ? c.json({ ok: true }) : c.json({ ok: false }, 503);
});

router.get("/ready", async (c) => {
  const limitRes = await applyRateLimit(c);
  if (limitRes) return limitRes;
  return _ready ? c.json({ ok: true }) : c.json({ ok: false }, 503);
});

router.get(
  "/api/version",
  apiDoc({ access: "public", response: "json", responseSchema: VERSION_RESPONSE }),
  async (c) => {
    const limitRes = await applyRateLimit(c);
    if (limitRes) return limitRes;
    return c.json({ version: pkg.version });
  },
);

router.get(
  "/api/whodis",
  apiDoc({ access: "public", response: "text" }),
  async (c) => {
    const limitRes = await applyRateLimit(c);
    if (limitRes) return limitRes;
    return c.text("deez nuts");
  },
);

export default router;
