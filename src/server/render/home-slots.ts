import { HOME_POSITION } from "../extensions/toolkit/types";
import { HOME_CARDS_ATTR } from "../../shared/home-cards";
import { expectHomeCards } from "./home-cards";
import { showPageSlots, type PageVisitor } from "./page-slots";
import { toolkitScriptTag } from "./toolkit-scripts";

const HOME = "#main-home";
const ROW = /class="degoog-strip\b/;

export const placeHomeSlots = async (
  html: string,
  visitor: PageVisitor,
): Promise<string> => {
  const shown = await showPageSlots(HOME_POSITION, visitor);
  if (!shown) return html;
  const script =
    !visitor.nojs && ROW.test(shown) ? await toolkitScriptTag() : "";
  const placed = new HTMLRewriter()
    .on(HOME, {
      element: (home) => void home.append(shown + script, { html: true }),
    })
    .transform(html);
  return visitor.nojs || placed.includes(`<html ${HOME_CARDS_ATTR}=`)
    ? placed
    : expectHomeCards(placed);
};
