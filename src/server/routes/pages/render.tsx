import { readFile } from "fs/promises";
import { join } from "path";
import { getAllCommandTranslators } from "../../extensions/commands/registry";
import { getAllEngineTranslators } from "../../extensions/engines/loader";
import { getAllMiddlewareTranslators } from "../../extensions/middleware/registry";
import { getAllSearchBarTranslators } from "../../extensions/search-bar/registry";
import { getAllTabTranslators } from "../../extensions/search-result-tabs/registry";
import { getAllSlotTranslators } from "../../extensions/slots/registry";
import {
  getThemeDataAttrs,
  getThemeHtml,
  getThemeRegions,
  getThemeTemplatesHtml,
  type LoadedTheme,
} from "../../extensions/themes/registry";
import type { PageView } from "../../extensions/themes/page-view";
import type { Translate } from "../../types/extension";
import {
  getEnabledPluginCss,
  getPluginScriptFolders,
  getPluginSettingsIds,
  PLUGIN_SCRIPT,
  getToolkitTranslators,
} from "../../utils/extension-support/plugin-assets";
import { assetVersion, fillVersions, pluginScriptVersion } from "../../utils/net/asset-version";
import { cssVersion } from "../../utils/net/cache-control";
import { asBoolean, asString, isDisabled } from "../../utils/settings/plugin-settings";
import {
  DEFAULT_ENGINE_ORIGIN_DISPLAY,
  isOriginDisplay,
} from "../../../shared/engines/engine-origins";
import {
  compileLexicons,
  syncVortexSignal,
  withBuffer,
} from "../../utils/extension-support/translation-circuit";
import { toolkitScriptTags } from "../../render/toolkit-scripts";
import { linkToolkitStyles, toolkitPageStyles } from "../../render/toolkit-styles";
import { mintToken } from "../../utils/security/link-token";
import { cssCheckOn } from "../../utils/security/bot-trap";
import { logger } from "../../utils/logger";
import { generateSearchNonce } from "../../utils/security/search-nonce";
import { leakBufferScript } from "../../utils/security/content-policy";
import { getInstanceSettings } from "../../utils/settings/server-settings";
import { numberSetting } from "../../utils/settings/settings-schema";
import { readShortcutsSettings } from "../../utils/settings/shortcuts-settings";
import { getClientShortcuts } from "../../extensions/shortcuts/registry";
import { isPasswordRequired } from "../settings/settings-auth";
import { readSyncedDefaults } from "../../utils/settings/synced-settings";
import { buildSettingsNav, buildSettingsTabSelect } from "./settings-nav";
import { PUBLIC_SETTINGS_NAV } from "../../../shared/settings/settings-tabs";
import { renderHtml } from "../../../shared/ui/tribute/html";
import { faviconShapeAttr } from "../../utils/settings/favicon-shape";
import { ThemeTemplate } from "../../../shared/ui/components/layout/theme-template";
import {
  DEFAULT_THEME_DIR,
  basePrefix,
  customCssTag,
  getCoreTranslator,
  getDefaultThemeTranslator,
  layerCoreCss,
  textDirection,
  themeCssLink,
} from "../../render/theme-assets";
import {
  beforeHeadEnd,
  subFirst,
} from "../../render/substitute";
import { windowGlobalScript } from "../../render/window-global-script";
import { markHomeCards } from "../../render/home-cards";
import { THEME_REGIONS_GLOBAL } from "../../../shared/theme-regions";
import { ApiKeyLocked } from "./api-key-locked";
import { ApiKeySection } from "./api-key-section";

const BASE_PREFIX = basePrefix();

interface DefaultThemeManifest {
  templates?: Record<string, string>;
}

let defaultManifestCache: DefaultThemeManifest | null = null;

async function getDefaultManifest(): Promise<DefaultThemeManifest> {
  if (defaultManifestCache) return defaultManifestCache;
  const raw = await readFile(join(DEFAULT_THEME_DIR, "theme.json"), "utf-8");
  defaultManifestCache = JSON.parse(raw) as DefaultThemeManifest;
  return defaultManifestCache;
}

async function getDefaultTemplatesHtml(): Promise<string> {
  const manifest = await getDefaultManifest();
  if (!manifest.templates) return "";
  const parts: string[] = [];
  for (const [id, filePath] of Object.entries(manifest.templates)) {
    const content = await readFile(join(DEFAULT_THEME_DIR, filePath), "utf-8");
    parts.push(renderHtml(<ThemeTemplate id={id} content={content} />));
  }
  return parts.join("\n");
}

export async function getTranslator(
  theme: LoadedTheme | null = null,
): Promise<Translate> {
  const baseT = await getDefaultThemeTranslator();
  const themeChain = theme?.t ? withBuffer(theme.t, baseT) : baseT;
  const coreT = await getCoreTranslator();
  return withBuffer(themeChain, coreT);
}

async function pluginAssetsPlaceholder(): Promise<string> {
  const parts: string[] = [];
  const css = await getEnabledPluginCss();
  if (css)
    parts.push(
      `<link rel="stylesheet" href="/api/plugins/styles.css?v=${cssVersion(css)}">`,
    );
  const pageStyles = await toolkitPageStyles();
  if (pageStyles) parts.push(pageStyles);
  for (const folder of getPluginScriptFolders()) {
    const settingsIds = getPluginSettingsIds(folder);
    let disabled = false;
    for (const sid of settingsIds) {
      if (await isDisabled(sid)) {
        disabled = true;
        break;
      }
    }
    if (disabled) continue;
    const version = await pluginScriptVersion(folder);
    if (!version) continue;
    parts.push(
      `<script type="module" src="/plugins/${folder}/${PLUGIN_SCRIPT}?v=${version}"><\/script>`,
    );
  }
  parts.push(...(await toolkitScriptTags()));
  return parts.join("\n  ");
}

export async function applyPagePlaceholders(
  html: string,
  t: Translate,
  { locale, theme }: PageView,
): Promise<string> {
  const themeAttrs = `${await getThemeDataAttrs(theme)}${await faviconShapeAttr()}`;
  const resolvedLocale = locale || "en";

  const entries: { namespace: string; translator: Translate }[] = [
    {
      namespace: "core",
      translator: await getCoreTranslator(),
    },
    {
      namespace: "themes/degoog",
      translator: await getDefaultThemeTranslator(),
    },
    ...getAllCommandTranslators(),
    ...getAllSlotTranslators(),
    ...getAllTabTranslators(),
    ...getAllEngineTranslators(),
    ...getAllMiddlewareTranslators(),
    ...getAllSearchBarTranslators(),
  ];
  if (theme?.t && theme.manifest?.name) {
    entries.push({
      namespace: `themes/${theme.manifest.name}`,
      translator: theme.t,
    });
  }

  const known = new Set(entries.map(({ namespace }) => namespace));
  entries.push(...getToolkitTranslators().filter(({ namespace }) => !known.has(namespace)));

  const clientTranslations = compileLexicons(entries, resolvedLocale);
  const translationsScript = `${windowGlobalScript("__DEGOOG_T__", clientTranslations)}\n  <script src="/public/t.js?v=${await assetVersion(theme)}"></script>`;

  let result = subFirst(html, "__LANG_ATTR__", resolvedLocale);
  result = subFirst(result, "__THEME_CSS__", await themeCssLink(theme));
  result = subFirst(result, "__THEME_ATTRS__", themeAttrs);
  result = subFirst(result, "__PLUGIN_ASSETS__", await pluginAssetsPlaceholder());
  result = subFirst(result, "__CUSTOM_CSS__", await customCssTag());
  result = subFirst(result, "__RTL_SUPPORT__", `dir=${textDirection(resolvedLocale)}`);
  const defaultTemplates = await getDefaultTemplatesHtml();
  const themeTemplates = await getThemeTemplatesHtml(theme);
  const allTemplates = [defaultTemplates, themeTemplates]
    .filter(Boolean)
    .join("\n");
  if (result.includes("__THEME_TEMPLATES__")) {
    result = subFirst(result, "__THEME_TEMPLATES__", allTemplates);
  } else if (allTemplates) {
    result = subFirst(result, "</body>", `${allTemplates}\n</body>`);
  }
  result = await linkToolkitStyles(result);
  result = layerCoreCss(result, theme);
  result = await fillVersions(result, theme);

  const regions = getThemeRegions(theme);
  if (regions) {
    result = beforeHeadEnd(result, windowGlobalScript(THEME_REGIONS_GLOBAL, regions));
  }

  const pageSettings = await getInstanceSettings();
  const anyApiKeyEnabled =
    asBoolean(pageSettings.apiKeySearchEnabled) ||
    asBoolean(pageSettings.apiKeySuggestEnabled);
  if (anyApiKeyEnabled) {
    const auth = generateSearchNonce();
    result = beforeHeadEnd(result, windowGlobalScript("__DEGOOG_SEARCH_AUTH__", auth));
  }

  result = beforeHeadEnd(result, translationsScript);
  const leakScript = leakBufferScript(asBoolean(pageSettings.blockClientLeaks));
  result = result.replace(/<head[^>]*>/i, (open) => `${open}\n  ${leakScript}`);
  result = await markHomeCards(result);

  result = syncVortexSignal(result, t, resolvedLocale);

  if (asString(pageSettings.privacyPolicy).trim()) {
    result = beforeHeadEnd(result, windowGlobalScript("__DEGOOG_PRIVACY_POLICY__", true));
  }

  const acDebounce = numberSetting("acDebounceMs", pageSettings.acDebounceMs, {
    min: 0,
    fallbackBelowMin: true,
  });
  result = beforeHeadEnd(result, windowGlobalScript("__DEGOOG_AC_DEBOUNCE__", acDebounce));

  const rawOriginDisplay = asString(pageSettings.engineOriginDisplay);
  const originDisplay = isOriginDisplay(rawOriginDisplay)
    ? rawOriginDisplay
    : DEFAULT_ENGINE_ORIGIN_DISPLAY;
  result = beforeHeadEnd(result, windowGlobalScript("__DEGOOG_ENGINE_ORIGINS__", originDisplay));

  const shortcutSettings = await readShortcutsSettings();
  const shortcutsConfig = {
    bindings: shortcutSettings.bindings,
    custom: await getClientShortcuts(),
  };
  result = beforeHeadEnd(result, windowGlobalScript("__DEGOOG_SHORTCUTS__", shortcutsConfig));

  const syncedDefaults = await readSyncedDefaults();
  if (Object.keys(syncedDefaults).length > 0) {
    result = beforeHeadEnd(result, windowGlobalScript("__DEGOOG_SYNCED_DEFAULTS__", syncedDefaults));
  }

  result = beforeHeadEnd(
    result,
    `<link rel="stylesheet" href="/public/icons/fontawesome/css/all.min.css?v=${await assetVersion(theme)}">`,
  );

  if (await cssCheckOn()) {
    try {
      const tok = mintToken();
      result = beforeHeadEnd(result, `<link rel="stylesheet" href="/style/v/${tok}">`);
    } catch (e) {
      logger.error(
        "link-token",
        `failed to mint token: ${e instanceof Error ? e.message : String(e)}`,
      );
    }
  }

  if (BASE_PREFIX) {
    result = beforeHeadEnd(result, windowGlobalScript("__DEGOOG_BASE_URL__", BASE_PREFIX));
    result = result.replace(
      /(<(?:link|script|a|form)[^>]*(?:href|src|action)=")\/(?!\/)/g,
      (_match, open: string) => `${open}${BASE_PREFIX}/`,
    );
  }

  return result;
}

export function isFullDocument(html: string): boolean {
  const trimmed = html.trimStart().toLowerCase();
  return trimmed.startsWith("<!doctype") || trimmed.startsWith("<html");
}

export async function getLayout(theme: LoadedTheme | null): Promise<string> {
  const themeLayout = await getThemeHtml(theme, "layout");
  if (themeLayout) return themeLayout;
  return Bun.file(`${DEFAULT_THEME_DIR}/layout.html`).text();
}

export async function buildLayoutPage(
  pageName: string,
  view: PageView,
  bodyClass?: string,
): Promise<string> {
  const layout = await getLayout(view.theme);
  const pageContent = await Bun.file(`${DEFAULT_THEME_DIR}/${pageName}`).text();
  const html = subFirst(
    subFirst(layout, "__PAGE_CONTENT__", pageContent),
    "__BODY_CLASS__",
    bodyClass ? `class="${bodyClass}"` : "",
  );
  const t = await getTranslator();
  return applyPagePlaceholders(html, t, view);
}

export async function buildThemedLayoutPage(
  themePageHtml: string,
  view: PageView,
  bodyClass?: string,
): Promise<string> {
  const layout = await getLayout(view.theme);
  const html = subFirst(
    subFirst(layout, "__PAGE_CONTENT__", themePageHtml),
    "__BODY_CLASS__",
    bodyClass ? `class="${bodyClass}"` : "",
  );
  const t = await getTranslator(view.theme);
  return applyPagePlaceholders(html, t, view);
}

export async function buildPage(
  filename: string,
  view: PageView,
): Promise<string> {
  let html = await Bun.file(`src/public/${filename}`).text();
  if (html.includes("__API_KEY_SECTION__")) {
    const content = isPasswordRequired()
      ? renderHtml(<ApiKeySection />)
      : renderHtml(<ApiKeyLocked />);
    html = subFirst(html, "__API_KEY_SECTION__", content);
  }
  if (html.includes("__SETTINGS_NAV__")) {
    html = subFirst(html, "__SETTINGS_NAV__", buildSettingsNav());
  }
  if (html.includes("__SETTINGS_TAB_SELECT__")) {
    html = subFirst(html, "__SETTINGS_TAB_SELECT__", buildSettingsTabSelect());
  }
  if (html.includes("__PUBLIC_SETTINGS_NAV__")) {
    html = subFirst(html, "__PUBLIC_SETTINGS_NAV__", buildSettingsNav(PUBLIC_SETTINGS_NAV));
  }
  if (html.includes("__PUBLIC_SETTINGS_TAB_SELECT__")) {
    html = subFirst(
      html,
      "__PUBLIC_SETTINGS_TAB_SELECT__",
      buildSettingsTabSelect(PUBLIC_SETTINGS_NAV),
    );
  }
  const t = await getTranslator();
  return applyPagePlaceholders(html, t, view);
}
