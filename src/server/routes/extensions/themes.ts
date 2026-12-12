import { Hono } from "hono";
import { readObjectBody } from "../../utils/net/hono";
import {
  getThemes,
  getActiveTheme,
  getActiveThemeId,
  setActiveTheme,
} from "../../extensions/themes/registry";
import { settingsAuth } from "../_guards";
import { apiDoc } from "../../utils/api-docs/api-doc";
import { flag, list, shape, text } from "../../utils/api-docs/schema";
import { versionedCacheControl } from "../../utils/net/cache-control";

const router = new Hono();

const THEMES_RESPONSE = shape({
  themes: list(shape({ id: text(), name: text(), description: text(), configurable: flag() })),
  activeId: text(undefined, { nullable: true }),
});

const ACTIVE_THEME_BODY = shape({ id: text("theme-id", { nullable: true }) }, ["id"]);

router.get(
  "/api/themes",
  apiDoc({ access: "public", response: "json", responseSchema: THEMES_RESPONSE }),
  async (c) => {
    const themes = getThemes();
    const activeId = await getActiveThemeId();
    return c.json({
      themes: themes.map((t) => ({
        id: t.id,
        name: t.manifest.name,
        description: t.manifest.description ?? "",
        configurable: !!t.manifest.settingsSchema?.length,
      })),
      activeId,
    });
  },
);

router.post(
  "/api/theme/active",
  apiDoc({ access: "admin", body: ACTIVE_THEME_BODY, response: "json" }),
  settingsAuth(),
  async (c) => {
    const body = await readObjectBody<{ id: string | null }>(c);
    if (!body) return c.json({ error: "Invalid JSON" }, 400);
    const ok = await setActiveTheme(body.id ?? null);
    if (!ok) return c.json({ error: "Theme not found" }, 400);
    return c.json({ ok: true, activeId: body.id });
  },
);

router.get("/theme/style.css", async (c) => {
  const theme = await getActiveTheme();
  if (!theme?.compiledCss) return c.notFound();
  return c.body(theme.compiledCss, 200, {
    "Content-Type": "text/css; charset=utf-8",
    "Cache-Control": versionedCacheControl(c.req.query("v"), theme.cssVersion),
  });
});

export default router;
