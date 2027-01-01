import { faviconShapeAttr } from "../utils/settings/favicon-shape";
import type { PageView } from "../extensions/themes/page-view";
import { getThemeDataAttrs, type LoadedTheme } from "../extensions/themes/registry";
import type { Translate } from "../types/extension";
import { mintToken } from "../utils/security/link-token";
import { logger } from "../utils/logger";
import { asString } from "../utils/settings/plugin-settings";
import { getInstanceSettings } from "../utils/settings/server-settings";
import { syncVortexSignal, withBuffer } from "../utils/extension-support/translation-circuit";
import { insertBeforeHeadEnd } from "./dom";
import {
  basePrefix,
  customCssTag,
  getCoreTranslator,
  getDefaultThemeTranslator,
  layerCoreCss,
  textDirection,
  themeCssLink,
} from "../render/theme-assets";
import { linkToolkitStyles, toolkitPageStyles } from "../render/toolkit-styles";
import { sub } from "../render/substitute";
import { fillVersions } from "../utils/net/asset-version";
import { isNojsCssCheckOn } from "./settings";
import { loadNojsTemplate } from "./templates";

const BASE_PREFIX = basePrefix();

const _escapeRe = (value: string): string =>
  value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

const _rootRelativeUrl = (prefix: string): RegExp =>
  new RegExp(
    `(<(?:link|script|a|form)[^>]*(?:href|src|action)=")/(?!/)(?!${_escapeRe(
      prefix.replace(/^\//, ""),
    )}(?:[/?#"]))`,
    "g",
  );

export const prefixRootRelativeUrls = (
  html: string,
  prefix: string,
): string =>
  prefix
    ? html.replace(_rootRelativeUrl(prefix), (_match, open: string) => `${open}${prefix}/`)
    : html;

const NOJS_STYLESHEET = '<link rel="stylesheet" href="/public/nojs.css?v=__APP_VERSION__">';
const FONTAWESOME_STYLESHEET = '<link rel="stylesheet" href="/public/icons/fontawesome/css/all.min.css?v=__APP_VERSION__">';

export const getNojsTranslator = async (theme: LoadedTheme | null): Promise<Translate> => {
  const baseT = await getDefaultThemeTranslator();
  const themeChain = theme?.t ? withBuffer(theme.t, baseT) : baseT;
  return withBuffer(themeChain, await getCoreTranslator());
};

export const loadNojsPartial = async (
  name: string,
  t: Translate,
  { locale, theme }: PageView,
): Promise<string | null> => {
  const template = await loadNojsTemplate(name, theme);
  if (template === null) return null;
  return syncVortexSignal(template, t, locale);
};

const _cssPingLink = async (): Promise<string> => {
  if (!(await isNojsCssCheckOn())) return "";
  try {
    return `<link rel="stylesheet" href="/style/v/${mintToken()}">`;
  } catch (err) {
    logger.error("nojs", "failed to mint css check token", err);
    return "";
  }
};

const _themeMode = async (): Promise<string> => {
  const settings = await getInstanceSettings();
  const fallback = asString(settings.defaultTheme);
  return fallback === "light" || fallback === "dark" ? fallback : "";
};

const _themeAttrs = async (theme: LoadedTheme | null): Promise<string> => {
  const mode = await _themeMode();
  const extra = `${await getThemeDataAttrs(theme)}${await faviconShapeAttr()}`;
  return mode ? ` data-theme="${mode}"${extra}` : extra;
};

const applyNojsPlaceholders = async (
  html: string,
  t: Translate,
  { locale, theme }: PageView,
): Promise<string> => {
  let result = sub(html, "__LANG_ATTR__", locale || "en");
  result = sub(result, "__THEME_ATTRS__", await _themeAttrs(theme));
  result = sub(result, "__RTL_SUPPORT__", `dir="${textDirection(locale)}"`);
  result = sub(result, "__THEME_CSS__", await themeCssLink(theme));
  result = sub(result, "__CUSTOM_CSS__", await customCssTag());
  result = sub(result, "__PLUGIN_ASSETS__", await toolkitPageStyles());
  result = sub(result, "__THEME_TEMPLATES__", "");
  result = await linkToolkitStyles(result);
  result = layerCoreCss(result, theme);
  result = await fillVersions(result, theme);

  result = syncVortexSignal(result, t, locale);

  result = prefixRootRelativeUrls(result, BASE_PREFIX);

  return result;
};

export const buildNojsDocument = async (
  content: string,
  view: PageView,
  bodyClass: string,
): Promise<string | null> => {
  const layout = await loadNojsTemplate("layout", view.theme);
  if (!layout) {
    logger.error("nojs", "missing nojs layout template");
    return null;
  }

  let html = sub(layout, "__PAGE_CONTENT__", content);
  html = sub(html, "__BODY_CLASS__", `class="${bodyClass}"`);
  html = await insertBeforeHeadEnd(
    html,
    `${NOJS_STYLESHEET}\n    ${FONTAWESOME_STYLESHEET}\n    ${await _cssPingLink()}\n  `,
  );

  return applyNojsPlaceholders(html, await getNojsTranslator(view.theme), view);
};

export const loadNojsShell = async (
  name: string,
  theme: LoadedTheme | null,
): Promise<string | null> => {
  const shell = await loadNojsTemplate(name, theme);
  if (!shell) logger.error("nojs", `missing nojs shell template: ${name}`);
  return shell;
};
