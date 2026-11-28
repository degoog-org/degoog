import { Hono } from "hono";
import { resolve } from "path";
import { commandBuiltinsDir } from "../../extensions/commands/builtins-dir";
import { findEngineLogo } from "../../extensions/engines/engine-logo";
import {
  enginesDir as getEnginesDir,
  pluginsDir as getPluginsDir,
  themesDir as getThemesDir,
  resolveContained,
} from "../../utils/paths";
import {
  getPluginNamespace,
  getScriptFolderSource,
} from "../../utils/extension-support/plugin-assets";
import { rewritePluginPaths, rewriteThemePaths } from "../../utils/extension-support/extension-id";
import { TTL_MS } from "../../utils/cache/cache";
import { routeSuffix } from "../../utils/net/route-path";
import { CSP_HEADER, SVG_CSP } from "../../utils/security/content-policy";

const NO_CACHE = "no-cache";
const STATIC_ASSET_CACHE = `public, max-age=${Math.floor(TTL_MS / 1000)}`;
const REWRITTEN_EXTS = new Set([".js", ".mjs", ".css"]);

const cacheFor = (ext: string): string =>
  REWRITTEN_EXTS.has(ext) ? NO_CACHE : STATIC_ASSET_CACHE;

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

const router = new Hono();

router.get("/plugins/:folder/*", async (c) => {
  const folder = c.req.param("folder");
  const rest = routeSuffix(c.req.path, `/plugins/${folder}`).replace(/^\//, "");
  if (!rest || rest.includes("..") || rest.startsWith("index.")) {
    return c.notFound();
  }
  const ext = rest.substring(rest.lastIndexOf("."));
  const mime = MIME_TYPES[ext];
  if (!mime) return c.notFound();
  const source = getScriptFolderSource(folder);
  const rootDir = source === "builtin" ? commandBuiltinsDir : getPluginsDir();
  const filePath = resolveContained(rootDir, folder, rest);
  if (!filePath) return c.notFound();
  const file = Bun.file(filePath);
  if (!(await file.exists())) return c.notFound();
  c.header("Content-Type", mime);
  c.header("Cache-Control", "no-cache");
  if (ext === ".svg") c.header(CSP_HEADER, SVG_CSP);

  if (ext === ".js" || ext === ".mjs") {
    const ns = getPluginNamespace(folder);
    if (ns) {
      const code = rewritePluginPaths(await file.text(), folder);
      const scoped = `(function(t){const __PLUGIN_ID__=${JSON.stringify(folder)};${code}\n})(window.scopedT(${JSON.stringify(ns)}));`;
      return c.body(scoped);
    }
  }

  return c.body(await file.arrayBuffer());
});

router.get("/engines/:folder/logo", async (c) => {
  const root = getEnginesDir();
  const dir = resolveContained(root, c.req.param("folder"));
  // Reject the engines root itself, since only an engine's own folder may serve a logo.
  if (!dir || dir === resolve(root)) return c.notFound();
  const logo = findEngineLogo(dir);
  if (!logo) return c.notFound();
  c.header("Content-Type", logo.mime);
  c.header("Cache-Control", STATIC_ASSET_CACHE);
  // SVGs can carry scripts, so lock them down with a CSP.
  if (logo.mime === MIME_TYPES[".svg"]) c.header(CSP_HEADER, SVG_CSP);
  return c.body(await Bun.file(logo.path).arrayBuffer());
});

router.get("/themes/:folder/*", async (c) => {
  const folder = c.req.param("folder");
  const rest = routeSuffix(c.req.path, `/themes/${folder}`).replace(/^\//, "");
  if (
    !rest ||
    rest.includes("..") ||
    rest.startsWith("index.") ||
    rest === "theme.json"
  ) {
    return c.notFound();
  }
  const ext = rest.substring(rest.lastIndexOf("."));
  const mime = MIME_TYPES[ext];
  if (!mime) return c.notFound();
  const filePath = resolveContained(getThemesDir(), folder, rest);
  if (!filePath) return c.notFound();
  const file = Bun.file(filePath);
  if (!(await file.exists())) return c.notFound();
  c.header("Content-Type", mime);
  c.header("Cache-Control", cacheFor(ext));
  if (ext === ".svg") c.header(CSP_HEADER, SVG_CSP);

  if (ext === ".js" || ext === ".mjs") {
    const ns = `themes/${folder}`;
    const code = await file.text();
    const scoped = `(function(t){${code}\n})(window.scopedT(${JSON.stringify(ns)}));`;
    return c.body(scoped);
  }
  if (ext === ".css") {
    return c.body(rewriteThemePaths(await file.text(), folder));
  }
  return c.body(await file.arrayBuffer());
});

export default router;
