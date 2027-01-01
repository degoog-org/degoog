import { searchButtonId } from "../../../shared/search-bar-action";
import { linkHref } from "../../../shared/utils/url";
import type { SearchBarAction } from "../../types/extension";
import { isDisabled } from "../../utils/settings/plugin-settings";
import { hasClientFiles } from "./client-script";
import { hidingAddresses } from "./errors";
import { tellingFailure } from "./failed-part";
import type { ExtensionHome } from "./home";
import type {
  SearchButtonList,
  ToolkitContext,
  ToolkitSearchButton,
  ToolkitSearchButtons,
} from "./types";
import { warnOnce } from "./warn-once";

const READY_ADDRESS = /^(?:data:image\/|\/)/i;
const OTHER_SITE = /^https?:\/\//i;
const FILE = /\.\w+$/;

export type ShowSearchButtons = (locale?: string) => Promise<SearchBarAction[]>;

const _problemIn = (
  button: ToolkitSearchButton,
  at: number,
  all: ToolkitSearchButton[],
): string | false => {
  const { id, bang, url } = button;
  if (typeof id !== "string" || !id.trim())
    return 'a search button needs an id, such as "mic"';
  if (all.findIndex((each) => each.id === id) < at)
    return `two search buttons have the id "${id}"`;
  return (
    Boolean(bang && url) &&
    `the search button "${id}" needs a bang or a url, not both`
  );
};

const _usable = (
  folder: string,
  given: SearchButtonList,
  hasScript: boolean,
): ToolkitSearchButton[] => {
  const buttons = given.filter((button): button is ToolkitSearchButton =>
    Boolean(button),
  );
  return buttons.filter((button, at) => {
    const problem = _problemIn(button, at, buttons);
    if (problem) warnOnce(`${folder}: ${problem}, so it isn't there`);
    else if (!button.bang && !button.url && !hasScript) {
      warnOnce(
        `${folder}: the search button "${button.id}" does nothing when clicked. Give it a bang or a url, or call ctx.onSearchButton("${button.id}", ...) in page.client.js`,
      );
    }
    return !problem;
  });
};

const _icon = (
  icon: string,
  ctx: ToolkitContext,
): Pick<SearchBarAction, "icon" | "iconName"> => {
  if (READY_ADDRESS.test(icon)) return { icon };
  if (OTHER_SITE.test(icon)) return { icon: ctx.signProxyUrl(icon) };
  return FILE.test(icon) ? { icon: ctx.file(icon) } : { iconName: icon };
};

const _click = ({
  bang,
  url,
}: ToolkitSearchButton): Pick<SearchBarAction, "type" | "trigger" | "url"> => {
  if (bang) return { type: "bang", trigger: bang.replace(/^!/, "") };
  return url ? { type: "navigate", url: linkHref(url) } : { type: "custom" };
};

const _toAction = (
  home: ExtensionHome,
  button: ToolkitSearchButton,
  ctx: ToolkitContext,
  locale?: string,
): SearchBarAction => {
  const { id, icon } = button;
  const name = home.sayIn(locale)(
    `searchButtons.${id}.label`,
    button.label || home.nameIn(locale),
  );
  return {
    id: searchButtonId(home.folder, id),
    extension: home.folder,
    ...(icon
      ? { label: "", title: name, ..._icon(icon, ctx) }
      : { label: name }),
    ..._click(button),
  };
};

export const toSearchButtons = async (
  home: ExtensionHome,
  dir: string,
  given: ToolkitSearchButtons,
): Promise<ShowSearchButtons> => {
  const { folder } = home;
  const hasScript = await hasClientFiles(dir);
  const listIn = typeof given === "function" ? given : () => given;
  if (Array.isArray(given)) _usable(folder, given, hasScript);
  const show = tellingFailure(
    folder,
    "searchButtons",
    "there are none",
    hidingAddresses(async (locale?: string) => {
      const ctx = await home.context({ locale });
      return _usable(folder, await listIn(ctx), hasScript).map((button) =>
        _toAction(home, button, ctx, locale),
      );
    }),
  );
  return async (locale) =>
    (await isDisabled(home.settingsId())) ? [] : show(locale).catch(() => []);
};
