import { slotContext } from "../extensions/slots/run";
import { getSlotPlugins } from "../extensions/slots/registry";
import { isHomeSlot } from "../extensions/toolkit/parts";
import type { SlotPlugin } from "../types/extension";
import { logger } from "../utils/logger";
import { withTimeout } from "../utils/net/with-timeout";
import { isDisabled } from "../utils/settings/plugin-settings";
import { HOME_CARDS_ATTR } from "../../shared/home-cards";
import { expectHomeCards } from "./home-cards";
import { toolkitScriptTag } from "./toolkit-scripts";

const HOME = "#main-home";
const TIMEOUT_MS = 1000;
const ROW = /class="degoog-strip\b/;

interface HomeVisitor {
  authenticated: boolean;
  clientIp?: string;
  locale?: string;
  nojs?: boolean;
}

const _show = async (slot: SlotPlugin, visitor: HomeVisitor): Promise<string> => {
  const id = slot.id ?? "";
  if (await isDisabled(id)) return "";
  try {
    const shown = Promise.resolve(slot.execute("", slotContext(visitor)));
    return (await withTimeout(shown, TIMEOUT_MS, id)).html;
  } catch (err) {
    logger.warn("extensions", `${id} is not on the home page`, err);
    return "";
  }
};

export const placeHomeSlots = async (html: string, visitor: HomeVisitor): Promise<string> => {
  const slots = getSlotPlugins().filter((slot) => isHomeSlot(slot) && (!visitor.nojs || slot.supportsNojs));
  if (slots.length === 0) return html;
  const shown = (await Promise.all(slots.map((slot) => _show(slot, visitor)))).join("");
  if (!shown) return html;
  const script = !visitor.nojs && ROW.test(shown) ? await toolkitScriptTag() : "";
  const placed = new HTMLRewriter()
    .on(HOME, { element: (home) => void home.append(shown + script, { html: true }) })
    .transform(html);
  return visitor.nojs || placed.includes(`<html ${HOME_CARDS_ATTR}=`) ? placed : expectHomeCards(placed);
};
