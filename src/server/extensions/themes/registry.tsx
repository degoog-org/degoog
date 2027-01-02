import { renderHtml } from "../../../shared/ui/tribute/html";
import { ThemeTemplate } from "../../../shared/ui/components/layout/theme-template";
import { mkdir, readdir, readFile } from "fs/promises";
import { join } from "path";
import { resolveThemeFile } from "./theme-file";
import {
  type ExtensionMeta,
  ExtensionStoreType,
  type Translate,
} from "../../types/extension";
import type { SettingField } from "../../../shared/settings/setting-field";
import { parseThemeRegions, type ThemeRegions } from "../../../shared/theme-regions";
import { logger } from "../../utils/logger";
import { buildThemeCssVars, type CssVarsFromSettings } from "./css-vars";
import {
  asString,
  getSettings,
  setSettings,
} from "../../utils/settings/plugin-settings";

export interface ThemeManifest {
  name: string;
  author?: string;
  description?: string;
  version?: string;
  css?: string;
  js?: string;
  settingsSchema?: SettingField[];
  dataAttrsFromSettings?: Record<string, string>;
  cssVarsFromSettings?: CssVarsFromSettings;
  regions?: unknown;
  layerCoreCss?: boolean;
  toolkit?: number;
  html?: {
    layout?: string;
    index?: string;
    search?: string;
    settings?: string;
    gandalf?: string;
    "robots-takeover"?: string;
    teapot?: string;
    "404"?: string;
  };
  templates?: Record<string, string>;
}

export interface LoadedTheme {
  id: string;
  manifest: ThemeManifest;
  dir: string;
  compiledCss?: string;
  cssVersion?: string;
  t?: Translate;
}

import { themesDir } from "../../utils/paths";
import { bootCircuitFromPath } from "../../utils/extension-support/translation-circuit";
import { buildExtensionMeta } from "../extension-meta";
import {
  makeExtID,
  rewriteThemeCss,
  rewriteThemePaths,
  spellOutImports,
} from "../../utils/extension-support/extension-id";
import { cssVersion } from "../../utils/net/cache-control";
import { THEME_SETTINGS_ID } from "../../utils/settings/core-settings-ids";

let themes: LoadedTheme[] = [];

export function getThemeSettingsId(themeId: string): string {
  return makeExtID(themeId, "theme");
}

async function compileThemeCss(
  theme: LoadedTheme,
): Promise<string | undefined> {
  const cssFile = theme.manifest.css;
  if (!cssFile) return undefined;

  try {
    const fullPath = resolveThemeFile(theme.dir, cssFile);
    if (!fullPath) return undefined;
    return rewriteThemeCss(
      spellOutImports(await readFile(fullPath, "utf-8")),
      theme.id,
    );
  } catch (err) {
    logger.debug("themes", `Failed to compile CSS for theme ${theme.id}`, err);
    return undefined;
  }
}

async function loadActiveThemeId(): Promise<string | null> {
  const theme = await getSettings(THEME_SETTINGS_ID);
  const active = asString(theme.active).trim();
  return active || null;
}

async function saveActiveThemeId(id: string | null): Promise<void> {
  await setSettings(THEME_SETTINGS_ID, { active: id ?? "" });
}

export async function initThemes(): Promise<void> {
  const loaded: LoadedTheme[] = [];

  try {
    const dir = themesDir();
    await mkdir(dir, { recursive: true });
    const entries = await readdir(dir, { withFileTypes: true });

    for (const entry of entries) {
      if (!entry.isDirectory()) continue;

      const themeDir = join(dir, entry.name);

      try {
        const manifestPath = resolveThemeFile(themeDir, "theme.json");
        if (!manifestPath) {
          logger.debug("themes", `Theme ${entry.name} has no theme.json`);
          continue;
        }
        const raw = await readFile(manifestPath, "utf-8");
        const manifest: ThemeManifest = JSON.parse(raw);

        if (!manifest.name) {
          logger.debug(
            "themes",
            `Theme ${entry.name} missing name in theme.json`,
          );
          continue;
        }

        const theme: LoadedTheme = {
          id: entry.name,
          manifest,
          dir: themeDir,
        };

        theme.compiledCss = await compileThemeCss(theme);
        if (theme.compiledCss) theme.cssVersion = cssVersion(theme.compiledCss);
        theme.t = await bootCircuitFromPath(
          themeDir,
          undefined,
          undefined,
          resolveThemeFile,
        );

        loaded.push(theme);
      } catch (err) {
        logger.debug("themes", `Failed to load theme: ${entry.name}`, err);
      }
    }
  } catch (err) {
    logger.debug("themes", "Failed to read themes directory", err);
  }

  themes = loaded;

  const activeId = await loadActiveThemeId();
  if (activeId && !getThemeById(activeId)) {
    await saveActiveThemeId(null);
  }
}

export function getThemes(): LoadedTheme[] {
  return themes;
}

export async function getActiveTheme(): Promise<LoadedTheme | null> {
  const activeId = await loadActiveThemeId();
  if (!activeId) return null;
  return getThemeById(activeId);
}

export async function getActiveThemeId(): Promise<string | null> {
  const theme = await getActiveTheme();
  return theme?.id ?? null;
}

export async function setActiveTheme(id: string | null): Promise<boolean> {
  if (id !== null && !getThemeById(id)) return false;
  await saveActiveThemeId(id);
  return true;
}

export function getThemeById(id: string): LoadedTheme | null {
  return themes.find((t) => t.id === id) ?? null;
}

export async function getThemeHtml(
  theme: LoadedTheme | null,
  page:
    | "layout"
    | "index"
    | "search"
    | "settings"
    | "gandalf"
    | "robots-takeover"
    | "teapot"
    | "404",
): Promise<string | null> {
  if (!theme) return null;
  const htmlFile = theme.manifest.html?.[page];
  if (!htmlFile) return null;

  try {
    const path = resolveThemeFile(theme.dir, htmlFile);
    if (!path) return null;
    return rewriteThemePaths(await readFile(path, "utf-8"), theme.id);
  } catch (err) {
    logger.debug("themes", `Failed to read theme HTML for page ${page}`, err);
    return null;
  }
}

export async function getThemeExtensionMeta(): Promise<ExtensionMeta[]> {
  const results: ExtensionMeta[] = [];

  for (const theme of themes) {
    const schema = theme.manifest.settingsSchema ?? [];
    const id = getThemeSettingsId(theme.id);
    results.push(
      await buildExtensionMeta({
        id,
        displayName: theme.manifest.name,
        description: theme.manifest.description ?? "Custom theme",
        type: ExtensionStoreType.Theme,
        schema,
        rawSettings: schema.length > 0 ? await getSettings(id) : {},
      }),
    );
  }

  return results;
}

export async function getThemeDataAttrs(theme: LoadedTheme | null): Promise<string> {
  if (
    !theme?.manifest.dataAttrsFromSettings ||
    Object.keys(theme.manifest.dataAttrsFromSettings).length === 0
  ) {
    return "";
  }
  const stored = await getSettings(getThemeSettingsId(theme.id));
  const parts: string[] = [];
  for (const [settingKey, attrSuffix] of Object.entries(
    theme.manifest.dataAttrsFromSettings,
  )) {
    let value = stored[settingKey];
    if (value == null || String(value).trim() === "") {
      const field = theme.manifest.settingsSchema?.find(
        (f) => f.key === settingKey,
      );
      if (field?.type === "select" && field.options?.length)
        value = field.options[0];
      if (value == null || String(value).trim() === "") continue;
    }
    const attrName = attrSuffix.startsWith("data-")
      ? attrSuffix
      : `data-${attrSuffix}`;
    const escaped = String(value).replace(/"/g, "&quot;").trim();
    parts.push(`${attrName}="${escaped}"`);
  }
  return parts.length > 0 ? " " + parts.join(" ") : "";
}

export const getThemeCssVars = async (theme: LoadedTheme | null): Promise<string> => {
  if (!theme?.manifest.cssVarsFromSettings) return "";
  return buildThemeCssVars(
    theme.manifest.cssVarsFromSettings,
    theme.manifest.settingsSchema ?? [],
    await getSettings(getThemeSettingsId(theme.id)),
  );
};

export const getThemeRegions = (theme: LoadedTheme | null): ThemeRegions | null =>
  parseThemeRegions(theme?.manifest.regions);

export async function getThemeTemplatesHtml(theme: LoadedTheme | null): Promise<string> {
  if (!theme?.manifest.templates) return "";
  const parts: string[] = [];
  for (const [id, filePath] of Object.entries(theme.manifest.templates)) {
    try {
      const path = resolveThemeFile(theme.dir, filePath);
      if (!path) continue;
      const content = rewriteThemePaths(
        await readFile(path, "utf-8"),
        theme.id,
      );
      parts.push(renderHtml(<ThemeTemplate id={id} content={content} />));
    } catch (err) {
      logger.debug(
        "themes",
        `Failed to read template file: ${filePath} for theme ${theme.id}`,
        err,
      );
    }
  }
  return parts.join("\n");
}

export async function reloadThemes(_bust = true): Promise<void> {
  await initThemes();
}
