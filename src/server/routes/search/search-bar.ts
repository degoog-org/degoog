import { Hono } from "hono";
import { getSearchBarActions } from "../../extensions/search-bar/registry";
import { apiDoc } from "../../utils/api-docs/api-doc";
import { getLocale } from "../../utils/net/hono";

const router = new Hono();

router.get(
  "/api/search-bar/actions",
  apiDoc({ access: "public", response: "json" }),
  async (c) => {
    const actions = await getSearchBarActions(await getLocale(c));
    return c.json({ actions });
  },
);

export default router;
