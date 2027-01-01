import { Hono } from "hono";
import { findPluginRoute, resolvePluginFolderId } from "../../extensions/plugin-routes/registry";
import { readRouteAddress } from "../../extensions/toolkit/route-address";
import { logger } from "../../utils/logger";
import { getPluginSettingsIds } from "../../utils/extension-support/plugin-assets";
import { isDisabled } from "../../utils/settings/plugin-settings";
import { getLocale } from "../../utils/net/hono";
import { getClientIp } from "../../utils/net/request";
import { routeSuffix } from "../../utils/net/route-path";
import { applyRateLimit } from "../../utils/security/rate-limit";
import { openRouteGate } from "../_guards";
import { withoutSearches } from "../../extensions/known-secrets";

const router = new Hono();

router.all("/api/plugin/:pluginId/*", async (c) => {
  const requestedId = c.req.param("pluginId");
  const { id, isNewVersion } = readRouteAddress(requestedId);
  const pluginId = resolvePluginFolderId(id);
  const settingsIds = getPluginSettingsIds(pluginId);
  for (const sid of settingsIds) {
    if (await isDisabled(sid)) {
      return c.json({ error: "This plugin is disabled" }, 403);
    }
  }
  const suffix = routeSuffix(c.req.path, `/api/plugin/${requestedId}`);
  const method = c.req.method.toLowerCase();
  const route = findPluginRoute(pluginId, method, suffix, isNewVersion);

  if (!route) return c.notFound();
  if (route.rateLimit) {
    const limited = await applyRateLimit(c, `ext:${pluginId}:`);
    if (limited) return limited;
  }
  const gate = await openRouteGate(c, route, `${method} /api/plugin/${pluginId}${suffix}`);
  if (gate instanceof Response) return gate;
  try {
    const t0 = performance.now();
    const res = await route.handler(c.req.raw, gate, async () => ({
      clientIp: getClientIp(c),
      locale: await getLocale(c),
    }));

    logger.debug(
      "plugin",
      `${pluginId} ${method} ${suffix} executed in ${Math.round(performance.now() - t0)}ms`,
    );

    return new Response(res.body, {
      status: res.status,
      statusText: res.statusText,
      headers: res.headers,
    });
  } catch (err) {
    logger.error(
      `Plugin route error [${pluginId}] ${method} ${suffix}:`,
      await withoutSearches(err),
    );
    return c.json({ error: "Plugin route failed" }, 500);
  }
});

export default router;
