import { join } from "path";
import { DEFAULT_THEME_DIR } from "../../render/theme-assets";
import { logger } from "../../utils/logger";
import { orLastWorking } from "../last-working";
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

const _checked = new Map<string, string>();
let _coreNames: Promise<Set<string>> | undefined;

const _readCoreNames = async (): Promise<Set<string>> =>
  new Set(
    _classNames(await _read(join(DEFAULT_THEME_DIR, CORE_STYLES))).filter(
      (name) => !name.startsWith(FOR_EVERYONE),
    ),
  );

const _warnAboutCoreNames = async (
  folder: string,
  css: string,
): Promise<void> => {
  if (_checked.get(folder) === css) return;
  _checked.set(folder, css);
  const core = await (_coreNames ??= _readCoreNames());
  const taken = _classNames(css).filter((name) => core.has(name));
  if (taken.length === 0) return;
  logger.warn(
    "extensions",
    `${folder}/${OWN_STYLES} uses class names core has too, so core's styles get in: ${taken.map((name) => `.${name}`).join(", ")}. Pick other names`,
  );
};

const _boxOf = (folder: string): string =>
  `[data-ext=${JSON.stringify(folder)}]`;

const _prepare = async (
  path: string,
  change: (css: string) => string | Promise<string>,
): Promise<string> => {
  const css = await _read(path);
  return orLastWorking(path, css, () => change(css));
};

export const readToolkitStyles = async (
  dir: string,
  folder: string,
): Promise<ToolkitStyles> => ({
  own: await _prepare(join(dir, OWN_STYLES), async (css) => {
    const scoped = scopeCss(css, _boxOf(folder));
    await _warnAboutCoreNames(folder, css);
    return scoped;
  }),
  page: await _prepare(join(dir, PAGE_STYLES), (css) =>
    mapSelectors(css, (selector) => selector),
  ),
});
