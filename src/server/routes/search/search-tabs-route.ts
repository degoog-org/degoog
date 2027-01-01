import type { Hono } from "hono";
import { listSearchTabs } from "../../search/tab-list";
import { getLocale } from "../../utils/net/hono";
import { apiDoc } from "../../utils/api-docs/api-doc";

export function registerSearchTabsRoutes(router: Hono): void {
  router.get(
    "/api/search-tabs",
    apiDoc({ access: "public", response: "json" }),
    async (c) => {
      return c.json({ tabs: await listSearchTabs(await getLocale(c)) });
    },
  );
}
