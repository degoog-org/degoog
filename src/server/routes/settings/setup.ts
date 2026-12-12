import { Hono } from "hono";
import { readObjectBody } from "../../utils/net/hono";
import {
  isWizardDisabled,
  readServerSettings,
  writeServerSettings,
} from "../../utils/settings/server-settings";
import { logger } from "../../utils/logger";
import { isPublicInstance } from "../../utils/runtime/public-instance";
import { settingsAuth } from "../_guards";
import { apiDoc } from "../../utils/api-docs/api-doc";
import { WIZARD_BODY, WIZARD_RESPONSE } from "../../utils/api-docs/shapes/misc";

const router = new Hono();

router.get(
  "/api/server-settings",
  apiDoc({ access: "public", response: "json", responseSchema: WIZARD_RESPONSE }),
  async (c) => {
    try {
      if (isWizardDisabled()) return c.json({ wizard: true, disabled: true });
      if (isPublicInstance()) return c.json({ wizard: true });
      const s = await readServerSettings();
      return c.json({ wizard: s.wizard });
    } catch (err) {
      logger.error("route:server-settings", "GET failed", err);
      return c.json({ wizard: true }, 500);
    }
  },
);

router.patch(
  "/api/server-settings",
  apiDoc({ access: "admin", body: WIZARD_BODY, response: "json", responseSchema: WIZARD_RESPONSE }),
  settingsAuth(),
  async (c) => {
    try {
      const body = (await readObjectBody<Record<string, unknown>>(c)) ?? {};
      const patch: { wizard?: boolean } = {};
      if (typeof body.wizard === "boolean") patch.wizard = body.wizard;
      const next = await writeServerSettings(patch);
      return c.json({ wizard: next.wizard });
    } catch (err) {
      logger.error("route:server-settings", "PATCH failed", err);
      return c.json({ error: "failed to update server settings" }, 500);
    }
  },
);

export default router;
