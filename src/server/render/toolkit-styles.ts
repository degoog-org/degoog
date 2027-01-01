import { cssVersion } from "../utils/net/cache-control";
import { getToolkitStyles } from "../utils/extension-support/plugin-assets";

export const TOOLKIT_STYLES_PATH = "/extensions/styles.css";
export const TOOLKIT_PAGE_STYLES_PATH = "/extensions/page.css";

const TOOLKIT_BASE =
  '<link rel="stylesheet" href="/public/toolkit.css?v=__APP_VERSION__">';
const CORE_STYLESHEET =
  /<link[^>]*href="[^"]*\/degoog-theme\/style\.css[^"]*"[^>]*>/i;
const HEAD_OPEN = /<head[^>]*>/i;

const _link = (path: string, css: string): string =>
  css ? `<link rel="stylesheet" href="${path}?v=${cssVersion(css)}">` : "";

export const linkToolkitStyles = async (html: string): Promise<string> => {
  const styles = await getToolkitStyles();
  if (!styles) return html;
  const links = [TOOLKIT_BASE, _link(TOOLKIT_STYLES_PATH, styles.own)].filter(
    Boolean,
  );
  const before = CORE_STYLESHEET.test(html) ? CORE_STYLESHEET : HEAD_OPEN;
  return html.replace(before, (tag) => [tag, ...links].join("\n    "));
};

export const toolkitPageStyles = async (): Promise<string> =>
  _link(TOOLKIT_PAGE_STYLES_PATH, (await getToolkitStyles())?.page ?? "");
