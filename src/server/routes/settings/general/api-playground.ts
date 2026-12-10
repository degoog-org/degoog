import { Hono } from "hono";
import { API_PLAYGROUND_ROUTE } from "../../../../shared/api-doc";
import { buildApiCatalogue } from "../../../utils/api-docs/catalogue";
import { apiDoc } from "../../../utils/api-docs/api-doc";
import { booleanSetting } from "../../../utils/settings/settings-schema";
import { getInstanceSettings } from "../../../utils/settings/server-settings";
import { getLocale } from "../../../utils/net/hono";
import { logger } from "../../../utils/logger";
import { settingsAuth } from "../../_guards";

const router = new Hono();

router.get(
  API_PLAYGROUND_ROUTE,
  apiDoc({ access: "admin", response: "json" }),
  settingsAuth(`GET ${API_PLAYGROUND_ROUTE}`),
  async (c) => {
    const settings = await getInstanceSettings();
    if (!booleanSetting("apiPlaygroundEnabled", settings.apiPlaygroundEnabled)) return c.notFound();
    try {
      return c.json(await buildApiCatalogue(getLocale(c) ?? "en"));
    } catch (err) {
      logger.error("api-playground", "catalogue build failed", err);
      return c.json({ error: "Catalogue build failed" }, 500);
    }
  },
);

export default router;
