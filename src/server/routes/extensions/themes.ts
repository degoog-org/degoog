import { Hono } from "hono";
import { readObjectBody } from "../../utils/net/hono";
import {
  getThemeById,
  getThemes,
  getActiveThemeId,
  setActiveTheme,
} from "../../extensions/themes/registry";
import { pickTheme } from "../../extensions/themes/page-view";
import { getThemeThumbnail, listThemesWithThumbnail } from "../../extensions/themes/thumbnails";
import type { ThemesResponse } from "../../../shared/settings/theme-choice";
import { settingsAuth } from "../_guards";
import { apiDoc } from "../../utils/api-docs/api-doc";
import { flag, list, shape, text } from "../../utils/api-docs/schema";
import { STATIC_ASSET_CACHE, versionedCacheControl } from "../../utils/net/cache-control";

const router = new Hono();

const THEMES_RESPONSE = shape({
  themes: list(shape({ id: text(), name: text(), description: text(), configurable: flag(), thumbnail: text(undefined, { nullable: true }) })),
  activeId: text(undefined, { nullable: true }),
});

const THUMBNAIL_PARAMS = shape({ id: text("installed-theme-id") }, ["id"]);

const ACTIVE_THEME_BODY = shape({ id: text("theme-id", { nullable: true }) }, ["id"]);

router.get(
  "/api/themes",
  apiDoc({ access: "public", response: "json", responseSchema: THEMES_RESPONSE }),
  async (c) => {
    const themes = getThemes();
    const activeId = await getActiveThemeId();
    const pictured = await listThemesWithThumbnail();
    return c.json<ThemesResponse>({
      themes: themes.map((t) => ({
        id: t.id,
        name: t.manifest.name,
        description: t.manifest.description ?? "",
        configurable: !!t.manifest.settingsSchema?.length,
        thumbnail: pictured.has(t.id)
          ? `/api/themes/${encodeURIComponent(t.id)}/thumbnail`
          : null,
      })),
      activeId,
    });
  },
);

router.get(
  "/api/themes/:id/thumbnail",
  apiDoc({ access: "public", params: THUMBNAIL_PARAMS, response: "image" }),
  async (c) => {
    const theme = getThemeById(c.req.param("id"));
    const path = theme && (await getThemeThumbnail(theme.id));
    if (!path) return c.json({ error: "Not found" }, 404);
    const file = Bun.file(path);
    return c.body(await file.arrayBuffer(), 200, {
      "Content-Type": file.type,
      "Cache-Control": STATIC_ASSET_CACHE,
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
  const theme = getThemeById(c.req.query("theme") ?? "") ?? (await pickTheme(c));
  if (!theme?.compiledCss) return c.notFound();
  return c.body(theme.compiledCss, 200, {
    "Content-Type": "text/css; charset=utf-8",
    "Cache-Control": versionedCacheControl(c.req.query("v"), theme.cssVersion),
  });
});

export default router;
