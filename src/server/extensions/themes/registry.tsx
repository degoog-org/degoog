import { renderHtml } from "../../../shared/ui/tribute/html";
import { ThemeTemplate } from "../../../shared/ui/components/layout/theme-template";
import { mkdir, readdir, readFile } from "fs/promises";
import { join } from "path";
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

const THEME_SETTINGS_ID = "theme";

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

interface LoadedTheme {
  id: string;
  manifest: ThemeManifest;
  dir: string;
  compiledCss?: string;
  cssVersion?: string;
  t?: Translate;
}

import { themesDir } from "../../utils/paths";
import { bootCircuitFromPath } from "../../utils/extension-support/translation-circuit";
import { refreshModules } from "../../utils/cache/module-cache";
import { buildExtensionMeta } from "../extension-meta";
import { makeExtID, rewriteThemeCss, rewriteThemePaths } from "../../utils/extension-support/extension-id";
import { cssVersion } from "../../utils/net/cache-control";

let themes: LoadedTheme[] = [];

export function getThemeSettingsId(themeId: string): string {
  return makeExtID(themeId, "theme");
}

async function compileThemeCss(
  theme: LoadedTheme,
): Promise<string | undefined> {
  const cssFile = theme.manifest.css;
  if (!cssFile) return undefined;

  const fullPath = join(theme.dir, cssFile);
  try {
    return rewriteThemeCss(await readFile(fullPath, "utf-8"), theme.id);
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

let themeGeneration = 0;

export function getThemeGeneration(): number {
  return themeGeneration;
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
      const manifestPath = join(themeDir, "theme.json");

      try {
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
        await refreshModules(manifestPath, themeDir, true);
        theme.t = await bootCircuitFromPath(themeDir);

        loaded.push(theme);
      } catch (err) {
        logger.debug("themes", `Failed to load theme: ${entry.name}`, err);
      }
    }
  } catch (err) {
    logger.debug("themes", "Failed to read themes directory", err);
  }

  themes = loaded;
  themeGeneration++;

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
  const theme = await getActiveTheme();
  if (!theme) return null;
  const htmlFile = theme.manifest.html?.[page];
  if (!htmlFile) return null;

  try {
    return rewriteThemePaths(
      await readFile(join(theme.dir, htmlFile), "utf-8"),
      theme.id,
    );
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

export async function getActiveThemeDataAttrs(): Promise<string> {
  const theme = await getActiveTheme();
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

export const getActiveThemeCssVars = async (): Promise<string> => {
  const theme = await getActiveTheme();
  if (!theme?.manifest.cssVarsFromSettings) return "";
  return buildThemeCssVars(
    theme.manifest.cssVarsFromSettings,
    theme.manifest.settingsSchema ?? [],
    await getSettings(getThemeSettingsId(theme.id)),
  );
};

export const getActiveThemeRegions = async (): Promise<ThemeRegions | null> =>
  parseThemeRegions((await getActiveTheme())?.manifest.regions);

export const isCoreCssLayered = async (): Promise<boolean> =>
  (await getActiveTheme())?.manifest.layerCoreCss === true;

export async function getThemeTemplatesHtml(): Promise<string> {
  const theme = await getActiveTheme();
  if (!theme?.manifest.templates) return "";
  const parts: string[] = [];
  for (const [id, filePath] of Object.entries(theme.manifest.templates)) {
    try {
      const content = rewriteThemePaths(
        await readFile(join(theme.dir, filePath), "utf-8"),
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
