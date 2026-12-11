import { Hono } from "hono";
import { API_PLAYGROUND_ROUTE } from "../../../../shared/api-doc";
import { buildApiCatalogue, catalogueResponse } from "../../../utils/api-docs/catalogue";
import { apiDoc } from "../../../utils/api-docs/api-doc";
import { booleanSetting } from "../../../utils/settings/settings-schema";
import { getInstanceSettings } from "../../../utils/settings/server-settings";
import { settingsAuth } from "../../_guards";

const router = new Hono();

router.get(
  API_PLAYGROUND_ROUTE,
  apiDoc({ access: "admin", response: "json" }),
  settingsAuth(`GET ${API_PLAYGROUND_ROUTE}`),
  async (c) => {
    const settings = await getInstanceSettings();
    if (!booleanSetting("apiPlaygroundEnabled", settings.apiPlaygroundEnabled)) return c.notFound();
    return catalogueResponse(c, buildApiCatalogue);
  },
);

export default router;
