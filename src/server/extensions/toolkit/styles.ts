import { join } from "path";
import { DEFAULT_THEME_DIR } from "../../render/theme-assets";
import { logger } from "../../utils/logger";
import { mapSelectors, scopeCss } from "./scope-css";

const OWN_STYLES = "index.css";
const PAGE_STYLES = "page.css";
const CORE_STYLES = "style.css";
const CLASS_NAME = /\.(-?[a-z_][\w-]*)/gi;
const FOR_EVERYONE = "degoog-";

const _read = async (path: string): Promise<string> => {
  const file = Bun.file(path);
  return (await file.exists()) ? file.text() : "";
};

const _classNames = (css: string): string[] => {
  const names = new Set<string>();
  mapSelectors(css, (selector) => {
    for (const [, name] of selector.matchAll(CLASS_NAME)) names.add(name);
    return selector;
  });
  return [...names];
};

export interface ToolkitStyles {
  own: string;
  page: string;
}

let _coreNames: Promise<Set<string>> | undefined;

const _readCoreNames = async (): Promise<Set<string>> =>
  new Set(_classNames(await _read(join(DEFAULT_THEME_DIR, CORE_STYLES))).filter((name) => !name.startsWith(FOR_EVERYONE)));

const _warnAboutCoreNames = async (folder: string, css: string): Promise<void> => {
  const core = await (_coreNames ??= _readCoreNames());
  const taken = _classNames(css).filter((name) => core.has(name));
  if (taken.length === 0) return;
  logger.warn(
    "extensions",
    `${folder}/${OWN_STYLES} uses class names core has too, so core's styles get in: ${taken.map((name) => `.${name}`).join(", ")}. Pick other names`,
  );
};

const _prepare = (
  folder: string,
  name: string,
  css: string,
  change: (css: string) => string,
): string => {
  try {
    return change(css);
  } catch (err) {
    logger.warn("extensions", `${folder}/${name} is left out`, err);
    return "";
  }
};

const _boxOf = (folder: string): string => `[data-ext=${JSON.stringify(folder)}]`;

export const readToolkitStyles = async (dir: string, folder: string): Promise<ToolkitStyles> => {
  const css = await _read(join(dir, OWN_STYLES));
  const own = _prepare(folder, OWN_STYLES, css, (text) => scopeCss(text, _boxOf(folder)));
  if (own) await _warnAboutCoreNames(folder, css);
  const page = _prepare(folder, PAGE_STYLES, await _read(join(dir, PAGE_STYLES)), (text) =>
    mapSelectors(text, (selector) => selector));
  return { own, page };
};
