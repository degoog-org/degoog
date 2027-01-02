import { getCommandHomeCards } from "../../extensions/commands/registry";
import { getSlotPlugins } from "../../extensions/slots/registry";
import type { HomeCards } from "../../types/extension";
import { isDisabled } from "../settings/plugin-settings";
import { withTimeout } from "../net/with-timeout";
import { logger } from "../logger";

const HOME_CARDS_TIMEOUT_MS = 1000;

export interface HomeCardsSource {
  id: string;
  homeCards?: HomeCards;
}

export const anyHomeCards = async (sources: HomeCardsSource[]): Promise<boolean> => {
  for (const { id, homeCards } of sources) {
    if (!homeCards || (await isDisabled(id))) continue;
    if (typeof homeCards !== "function") return true;
    try {
      const answer = Promise.resolve(homeCards());
      if (await withTimeout(answer, HOME_CARDS_TIMEOUT_MS, `${id} home cards`)) return true;
    } catch (err) {
      logger.warn("extensions", `homeCards check failed for ${id}`, err);
    }
  }
  return false;
};

export const expectsHomeCards = (): Promise<boolean> =>
  anyHomeCards([
    ...getCommandHomeCards(),
    ...getSlotPlugins().map((slot) => ({
      id: slot.id ?? "",
      homeCards: typeof slot.homeCards === "function" ? slot.homeCards.bind(slot) : slot.homeCards,
    })),
  ]);
