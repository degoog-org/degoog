import { listSearchTabs } from "../search/tab-list";
import type { NojsTab } from "./context";
import { DEFAULT_SEARCH_TYPE, toTabType } from "../../shared/search-types";

export const WEB_TAB_ID = DEFAULT_SEARCH_TYPE;

export const nojsTabType = (tabId: string): string =>
  tabId === WEB_TAB_ID ? WEB_TAB_ID : toTabType(tabId);

export const listNojsTabs = async (
  webLabel: string,
  locale?: string,
): Promise<NojsTab[]> => {
  const tabs = await listSearchTabs(locale);
  return [
    { id: WEB_TAB_ID, name: webLabel },
    ...tabs.map((tab) => ({ id: tab.id, name: tab.name })),
  ];
};
