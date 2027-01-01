import type { Context } from "hono";
import { slotContext } from "../extensions/slots/run";
import { getSlotPlugins } from "../extensions/slots/registry";
import { placeOf } from "../extensions/toolkit/parts";
import type { PagePlace } from "../extensions/toolkit/types";
import type { SlotPlugin } from "../types/extension";
import { logger } from "../utils/logger";
import { getClientIp } from "../utils/net/request";
import { withTimeout } from "../utils/net/with-timeout";
import { isDisabled } from "../utils/settings/plugin-settings";

const TIMEOUT_MS = 1000;

const PLACE_NAMES: Record<PagePlace, string> = {
  home: "on the home page",
  header: "in the header",
};

export interface PageVisitor {
  authenticated: boolean;
  clientIp?: string;
  locale?: string;
  nojs?: boolean;
}

export const pageVisitor = (
  c: Context,
  locale: string | undefined,
  authenticated: boolean,
): PageVisitor => ({
  authenticated,
  clientIp: getClientIp(c),
  locale,
});

const _show = async (
  slot: SlotPlugin,
  place: PagePlace,
  visitor: PageVisitor,
): Promise<string> => {
  const id = slot.id ?? "";
  if (await isDisabled(id)) return "";
  try {
    const shown = Promise.resolve(slot.execute("", slotContext(visitor)));
    return (await withTimeout(shown, TIMEOUT_MS, id)).html;
  } catch (err) {
    logger.warn("extensions", `${id} is not ${PLACE_NAMES[place]}`, err);
    return "";
  }
};

export const showPageSlots = async (
  place: PagePlace,
  visitor: PageVisitor,
): Promise<string> => {
  const slots = getSlotPlugins().filter(
    (slot) => placeOf(slot) === place && (!visitor.nojs || slot.supportsNojs),
  );
  return (
    await Promise.all(slots.map((slot) => _show(slot, place, visitor)))
  ).join("");
};
