import { Hono } from "hono";
import { readPrivacyPolicy } from "../../utils/settings/privacy-policy";
import { apiDoc } from "../../utils/api-docs/api-doc";
import { MARKDOWN_RESPONSE } from "../../utils/api-docs/shapes/misc";

const router = new Hono();

router.get(
  "/api/privacy-policy",
  apiDoc({ access: "public", response: "json", responseSchema: MARKDOWN_RESPONSE }),
  async (c) =>
    c.json({ markdown: await readPrivacyPolicy() }),
);

export default router;
