import { access, readFile, readdir } from "fs/promises";
import { join } from "path";
import type { LoadedTheme, ThemeManifest } from "../extensions/themes/registry";
import { resolveThemeFile } from "../extensions/themes/theme-file";
import { rewriteThemePaths } from "../utils/extension-support/extension-id";
import { logger } from "../utils/logger";
import { DEFAULT_THEME_DIR } from "../render/theme-assets";
import { sanitizeTemplate } from "./dom";

const DEFAULT_NOJS_DIR = `${DEFAULT_THEME_DIR}/nojs`;
const NOJS_DIR_NAME = "nojs";
const SAFE_NAME_RE = /^[\w-]+$/;
const HTML_SUFFIX = ".html";

export const NOJS_TEMPLATE_NAMES = [
  "layout",
  "index",
  "search",
  "home-header",
  "home-search",
  "home-footer",
  "search-header",
  "result",
  "image-card",
  "logo",
  "tabs",
  "pagination",
] as const;

const KNOWN_FILES = new Set(
  NOJS_TEMPLATE_NAMES.map((name) => `${name}${HTML_SUFFIX}`),
);

const auditedThemes = new Set<string>();
const DEFAULT_TEMPLATES = {};
const resolved = new WeakMap<object, Map<string, string | null>>();

let defaultManifest: ThemeManifest | null = null;

const _exists = async (path: string): Promise<boolean> => {
  try {
    await access(path);
    return true;
  } catch {
    return false;
  }
};

const _auditOverrides = async (dir: string, themeId: string): Promise<void> => {
  if (auditedThemes.has(themeId)) return;
  auditedThemes.add(themeId);
  let entries: string[];
  try {
    entries = await readdir(dir);
  } catch {
    return;
  }
  const strays = entries.filter(
    (entry) => entry.endsWith(HTML_SUFFIX) && !KNOWN_FILES.has(entry),
  );
  if (strays.length === 0) return;
  logger.warn(
    "nojs",
    `theme ${themeId} ships nojs templates that degoog never loads: ${strays.join(", ")}. ` +
      `Overrides are matched by exact filename, one of ${NOJS_TEMPLATE_NAMES.join(", ")} with a ${HTML_SUFFIX} suffix.`,
  );
};

const _readOverride = async (
  path: string,
  themeId: string,
  fileName: string,
): Promise<string | null> => {
  try {
    return rewriteThemePaths(await readFile(path, "utf-8"), themeId);
  } catch (err) {
    if (await _exists(path)) {
      logger.warn(
        "nojs",
        `theme ${themeId} has a nojs/${fileName} override that could not be read, falling back to the default template`,
        err,
      );
    } else {
      logger.debug("nojs", `theme ${themeId} has no nojs/${fileName} override`, err);
    }
    return null;
  }
};

const _manifestFile = (
  manifest: ThemeManifest | null,
  name: string,
): string | null =>
  manifest?.html?.[name as keyof NonNullable<ThemeManifest["html"]>] ??
  manifest?.templates?.[name] ??
  null;

const _readDefaultManifest = async (): Promise<ThemeManifest | null> => {
  if (defaultManifest) return defaultManifest;
  try {
    defaultManifest = JSON.parse(
      await readFile(join(DEFAULT_THEME_DIR, "theme.json"), "utf-8"),
    ) as ThemeManifest;
  } catch (err) {
    logger.error("nojs", "could not read the default theme manifest", err);
    defaultManifest = null;
  }
  return defaultManifest;
};

const _readInherited = async (
  dir: string,
  file: string,
  themeId: string | null,
  name: string,
): Promise<string | null> => {
  try {
    const path = themeId ? resolveThemeFile(dir, file) : join(dir, file);
    if (!path) return null;
    const raw = await readFile(path, "utf-8");
    return themeId ? rewriteThemePaths(raw, themeId) : raw;
  } catch (err) {
    logger.debug(
      "nojs",
      `could not inherit the normal template for ${name} from ${dir}`,
      err,
    );
    return null;
  }
};

const _resolve = async (
  name: string,
  theme: LoadedTheme | null,
): Promise<string | null> => {
  const fileName = `${name}${HTML_SUFFIX}`;

  if (theme) {
    const dir = join(theme.dir, NOJS_DIR_NAME);
    await _auditOverrides(dir, theme.id);
    const path = resolveThemeFile(theme.dir, NOJS_DIR_NAME, fileName);
    const override = path && (await _readOverride(path, theme.id, fileName));
    if (override !== null) return override;
  }

  try {
    return await readFile(join(DEFAULT_NOJS_DIR, fileName), "utf-8");
  } catch (err) {
    logger.debug("nojs", `no default nojs override for ${fileName}`, err);
  }

  if (theme) {
    const file = _manifestFile(theme.manifest, name);
    if (file) {
      const inherited = await _readInherited(theme.dir, file, theme.id, name);
      if (inherited !== null) return inherited;
    }
  }

  const file = _manifestFile(await _readDefaultManifest(), name);
  if (!file) {
    logger.error("nojs", `no template is registered for the nojs name: ${name}`);
    return null;
  }
  const inherited = await _readInherited(DEFAULT_THEME_DIR, file, null, name);
  if (inherited === null) {
    logger.error("nojs", `Failed to read default nojs template: ${fileName}`);
  }
  return inherited;
};

const _resolvedFor = (theme: LoadedTheme | null): Map<string, string | null> => {
  const owner = theme ?? DEFAULT_TEMPLATES;
  const known = resolved.get(owner) ?? new Map<string, string | null>();
  resolved.set(owner, known);
  return known;
};

export const loadNojsTemplate = async (
  name: string,
  theme: LoadedTheme | null,
): Promise<string | null> => {
  if (!SAFE_NAME_RE.test(name)) return null;

  const cached = _resolvedFor(theme);
  const hit = cached.get(name);
  if (hit !== undefined) return hit;

  const html = await _resolve(name, theme);
  const template = html === null ? null : await sanitizeTemplate(html);
  cached.set(name, template);
  return template;
};
