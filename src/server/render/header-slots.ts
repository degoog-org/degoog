import { HEADER_POSITION } from "../extensions/toolkit/types";
import { showPageSlots, type PageVisitor } from "./page-slots";

const COGS = ["#nav-settings-top", "#nav-settings-results"];
const COGS_ON_THEIR_OWN = ["#results-header > #nav-settings-results", "template > #nav-settings-results"];
const OPEN = '<div class="degoog-header-tools">';
const CLOSE = "</div>";

export const placeHeaderSlots = async (html: string, visitor: PageVisitor): Promise<string> => {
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
        if (isOnItsOwn) cog.before(`${OPEN}${shown}`, { html: true }).after(CLOSE, { html: true });
        else cog.before(`${OPEN}${shown}${CLOSE}`, { html: true });
        isOnItsOwn = false;
      },
    });
  }
  return rewriter.transform(html);
};
