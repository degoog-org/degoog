import { COG_LOOK_ATTR, HEADER_TOOLS, cogLook } from "../../shared/header-look";
import { escapeAttribute } from "../../shared/ui/tribute/escape";
import { HEADER_POSITION } from "../extensions/toolkit/types";
import { showPageSlots, type PageVisitor } from "./page-slots";

const COGS = ["#nav-settings-top", "#nav-settings-results"];
const COGS_ON_THEIR_OWN = [
  "#results-header > #nav-settings-results",
  "template > #nav-settings-results",
];
const BUTTONS = [
  "[data-ext] > .degoog-icon-btn",
  "[data-ext] > degoog-part > .degoog-icon-btn",
];
const CLOSE = "</div>";

/** @deprecated old extension system */
const OLD_NAMES = "apps-pocket-wrapper theme-picker-wrapper";

const _dress = (buttons: string, look: string[]): string => {
  if (!look.length) return buttons;
  const rewriter = new HTMLRewriter();
  for (const selector of BUTTONS) {
    rewriter.on(selector, {
      element: (button) => {
        const own = button.getAttribute("class")?.split(/\s+/) ?? [];
        button.setAttribute("class", [...new Set([...own, ...look])].join(" "));
      },
    });
  }
  return rewriter.transform(buttons);
};

const _openTools = (buttons: string, classes: string | null): string => {
  const look = cogLook(classes);
  const attribute = look.length
    ? ` ${COG_LOOK_ATTR}="${escapeAttribute(look.join(" "))}"`
    : "";
  return `<div class="${HEADER_TOOLS} ${OLD_NAMES}"${attribute}>${_dress(buttons, look)}`;
};

export const placeHeaderSlots = async (
  html: string,
  visitor: PageVisitor,
): Promise<string> => {
  const shown = await showPageSlots(HEADER_POSITION, visitor);
  if (!shown) return html;
  let isOnItsOwn = false;
  const rewriter = new HTMLRewriter();
  for (const selector of COGS_ON_THEIR_OWN) {
    rewriter.on(selector, {
      element: () => {
        isOnItsOwn = true;
      },
    });
  }
  for (const selector of COGS) {
    rewriter.on(selector, {
      element: (cog) => {
        const tools = _openTools(shown, cog.getAttribute("class"));
        if (isOnItsOwn)
          cog.before(tools, { html: true }).after(CLOSE, { html: true });
        else cog.before(`${tools}${CLOSE}`, { html: true });
        isOnItsOwn = false;
      },
    });
  }
  return rewriter.transform(html);
};
