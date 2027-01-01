import { Hono } from "hono";
import { etag, RETAINED_304_HEADERS } from "hono/etag";
import { findEngineLogo } from "../../extensions/engines/engine-logo";
import { isOldEntry } from "../../extensions/deprecated/files";
import { isServerScript } from "../../extensions/toolkit/server-script";
import { pickTheme } from "../../extensions/themes/page-view";
import {
  enginesDir as getEnginesDir,
  themesDir as getThemesDir,
  resolveChild,
} from "../../utils/paths";
import { resolveThemeFile } from "../../extensions/themes/theme-file";
import {
  getPluginNamespace,
  pluginAssetPath,
} from "../../utils/extension-support/plugin-assets";
import { rewritePluginPaths, rewriteThemeCss } from "../../utils/extension-support/extension-id";
import { assetCacheControl, scriptVersion } from "../../utils/net/asset-version";
import { STATIC_ASSET_CACHE, versionedCacheControl } from "../../utils/net/cache-control";
import { routeSuffix } from "../../utils/net/route-path";
import { CSP_HEADER, SVG_CSP } from "../../utils/security/content-policy";

const MIME_TYPES: Record<string, string> = {
  ".js": "application/javascript",
  ".mjs": "application/javascript",
  ".css": "text/css",
  ".html": "text/html",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".gif": "image/gif",
  ".webp": "image/webp",
  ".ttf": "font/ttf",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
};

const isEntryFile = (rest: string): boolean =>
  rest.toLowerCase().startsWith("index.");

const revalidated = etag({ retainedHeaders: [...RETAINED_304_HEADERS, CSP_HEADER] });

const router = new Hono();

router.get("/plugins/:folder/*", revalidated, async (c) => {
  const folder = c.req.param("folder");
  const rest = routeSuffix(c.req.path, `/plugins/${folder}`).replace(/^\//, "");
  if (!rest || rest.includes("..") || isEntryFile(rest)) {
    return c.notFound();
  }
  /** @deprecated old extension system */
  if (isOldEntry(rest)) return c.notFound();
  const ext = rest.substring(rest.lastIndexOf("."));
  const mime = MIME_TYPES[ext];
  if (!mime) return c.notFound();
  const filePath = pluginAssetPath(folder, rest);
  if (!filePath) return c.notFound();
  const file = Bun.file(filePath);
  if (!(await file.exists())) return c.notFound();
  if (await isServerScript(folder, rest)) return c.notFound();
  c.header("Content-Type", mime);
  c.header("Cache-Control", "no-cache");
  if (ext === ".svg") c.header(CSP_HEADER, SVG_CSP);

  if (ext === ".js" || ext === ".mjs") {
    const ns = getPluginNamespace(folder);
    if (ns) {
      const source = await file.text();
      c.header(
        "Cache-Control",
        versionedCacheControl(c.req.query("v"), scriptVersion(ns, source)),
      );
      const code = rewritePluginPaths(source, folder);
      const scoped = `(function(t){const __PLUGIN_ID__=${JSON.stringify(folder)};${code}\n})(window.scopedT(${JSON.stringify(ns)}));`;
      return c.body(scoped);
    }
  }

  return c.body(await file.arrayBuffer());
});

router.get("/engines/:folder/logo", async (c) => {
  const dir = resolveChild(getEnginesDir(), c.req.param("folder"));
  if (!dir) return c.notFound();
  const logo = findEngineLogo(dir);
  if (!logo) return c.notFound();
  c.header("Content-Type", logo.mime);
  c.header("Cache-Control", STATIC_ASSET_CACHE);
  if (logo.mime === MIME_TYPES[".svg"]) c.header(CSP_HEADER, SVG_CSP);
  return c.body(await Bun.file(logo.path).arrayBuffer());
});

router.get("/themes/:folder/*", async (c) => {
  const folder = c.req.param("folder");
  const rest = routeSuffix(c.req.path, `/themes/${folder}`).replace(/^\//, "");
  if (
    !rest ||
    rest.includes("..") ||
    isEntryFile(rest) ||
    rest.toLowerCase() === "theme.json"
  ) {
    return c.notFound();
  }
  const ext = rest.substring(rest.lastIndexOf("."));
  const mime = MIME_TYPES[ext];
  if (!mime) return c.notFound();
  const themeDir = resolveChild(getThemesDir(), folder);
  const filePath = themeDir && resolveThemeFile(themeDir, rest);
  if (!filePath) return c.notFound();
  const file = Bun.file(filePath);
  if (!(await file.exists())) return c.notFound();
  c.header("Content-Type", mime);
  const bytes = await file.arrayBuffer();
  const theme = await pickTheme(c);
  c.header(
    "Cache-Control",
    await assetCacheControl(rest, theme?.id === folder ? c.req.query("v") : undefined, theme),
  );
  if (ext === ".svg") c.header(CSP_HEADER, SVG_CSP);

  if (ext === ".js" || ext === ".mjs") {
    const ns = `themes/${folder}`;
    const code = new TextDecoder().decode(bytes);
    const scoped = `(function(t){${code}\n})(window.scopedT(${JSON.stringify(ns)}));`;
    return c.body(scoped);
  }
  if (ext === ".css") {
    return c.body(rewriteThemeCss(new TextDecoder().decode(bytes), folder));
  }
  return c.body(bytes);
});

export default router;
