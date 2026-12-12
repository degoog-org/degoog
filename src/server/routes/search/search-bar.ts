import { Hono } from "hono";
import { getSearchBarActions } from "../../extensions/search-bar/registry";
import { apiDoc } from "../../utils/api-docs/api-doc";

const router = new Hono();

router.get(
  "/api/search-bar/actions",
  apiDoc({ access: "public", response: "json" }),
  async (c) => {
    const actions = await getSearchBarActions();
    return c.json({ actions });
  },
);

export default router;
