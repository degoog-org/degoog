import { state } from "../../state";
import { getBase } from "../../utils/net/base-url";
import { performSearch } from "../../utils/search/actions/search-actions-perform";
import { getEnabledSearchTypes } from "../../utils/search/engines";
import { isBangTabVisible, setActiveTab } from "../../utils/navigation/navigation";
import { makePressable } from "../../utils/dom/press-keys";
import { performTabSearch } from "./tab-search";
import { getTabOrder, applyTabOrder } from "../../utils/settings/tab-order";
import { TAB_ORDER_SAVED } from "../../constants";
import {
  DEFAULT_SEARCH_TYPE,
  isEngineTabId,
  isTabType,
  stripEngineTabPrefix,
  stripTabTypePrefix,
  toTabType,
} from "../../../shared/search-types";

interface TabInfo {
  id: string;
  name: string;
  icon: string | null;
}

const themeT = window.scopedT("themes/degoog");

let pluginTabs: TabInfo[] = [];
let tabsReady: Promise<void> | null = null;

export function initTabs(): void {
  document.querySelectorAll<HTMLElement>(".results-tab").forEach((tab) => {
    makePressable(tab, "button");
    tab.addEventListener("click", () => {
      const type = tab.dataset.type;
      if (state.currentQuery && type) {
        if (isTabType(type)) {
          void performTabSearch(state.currentQuery, stripTabTypePrefix(type));
        } else {
          void performSearch(state.currentQuery, type);
        }
      }
    });
  });

  tabsReady = _loadPluginTabs();

  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState === "visible") void _loadPluginTabs();
  });

  window.addEventListener("extensions-saved", () => {
    void _loadPluginTabs();
  });

  window.addEventListener(TAB_ORDER_SAVED, () => {
    void getTabOrder().then(_reorderDomTabs);
  });
}

const _tabKey = (el: HTMLElement): string => {
  const type = el.dataset.type ?? "";
  if (type === DEFAULT_SEARCH_TYPE) return DEFAULT_SEARCH_TYPE;
  if (isTabType(type)) return stripEngineTabPrefix(stripTabTypePrefix(type));
  return type;
};

const _reorderDomTabs = (order: string[]): void => {
  const container = document.getElementById("results-tabs");
  const toolsBar = document.getElementById("tools-bar");
  if (!container || !toolsBar || !order.length) return;

  const tabs = Array.from(container.querySelectorAll<HTMLElement>(".results-tab"));
  const byKey = new Map<string, HTMLElement>();
  for (const tab of tabs) byKey.set(_tabKey(tab), tab);

  for (const key of applyTabOrder([...byKey.keys()], order)) {
    const el = byKey.get(key);
    if (el) container.insertBefore(el, toolsBar);
  }
};

const _tabLabel = (tab: TabInfo): string => {
  if (!isEngineTabId(tab.id)) return tab.name;
  const key = `search-templates.tabs.${stripEngineTabPrefix(tab.id)}`;
  const translated = themeT(key);
  return translated !== key ? translated : tab.name;
};

const _tabOrderKey = (tab: TabInfo): string => stripEngineTabPrefix(tab.id);

const _loadPluginTabs = async (): Promise<void> => {
  try {
    const [res, enabledTypes, savedOrder] = await Promise.all([
      fetch(`${getBase()}/api/search-tabs`),
      getEnabledSearchTypes(),
      getTabOrder(),
    ]);
    if (!res.ok) return;
    const data = (await res.json()) as { tabs: TabInfo[] };
    const filtered = (data.tabs || []).filter((tab) => {
      if (!isEngineTabId(tab.id)) return true;
      return enabledTypes.has(stripEngineTabPrefix(tab.id));
    });

    const orderedKeys = applyTabOrder(filtered.map(_tabOrderKey), savedOrder);
    pluginTabs = orderedKeys
      .map((k) => filtered.find((t) => _tabOrderKey(t) === k))
      .filter((t): t is TabInfo => t !== undefined);

    _renderPluginTabs();
    _reorderDomTabs(savedOrder);
  } catch (err) {
    console.debug("[tabs] plugin tabs load failed", err);
  }
};

function _renderPluginTabs(): void {
  const tabsContainer = document.getElementById("results-tabs");
  const toolsWrap = document.getElementById("tools-bar");
  if (!tabsContainer || !toolsWrap) return;

  const activeType = tabsContainer.querySelector<HTMLElement>(".results-tab.active")?.dataset.type;

  tabsContainer
    .querySelectorAll(".results-tab[data-plugin-tab]")
    .forEach((el) => el.remove());

  for (const tab of pluginTabs) {
    const el = document.createElement("div");
    el.className = "results-tab degoog-tab";
    el.dataset.type = toTabType(tab.id);
    el.dataset.pluginTab = "true";
    el.textContent = _tabLabel(tab);
    makePressable(el, "button");

    const bangVisible = isBangTabVisible(el.dataset.type);
    if (bangVisible !== undefined) {
      el.dataset.bangHidden = bangVisible ? "" : "true";
      if (!bangVisible) el.style.display = "none";
    }

    tabsContainer.insertBefore(el, toolsWrap);

    el.addEventListener("click", () => {
      if (state.currentBangQuery) {
        void performSearch(state.currentBangQuery, toTabType(tab.id));
      } else if (state.currentQuery) {
        void performTabSearch(state.currentQuery, tab.id);
      }
    });
  }

  const wanted = activeType ?? (state.currentBangQuery ? undefined : state.currentType);
  if (wanted) setActiveTab(wanted);
}

export const getPluginTabIds = async (): Promise<Set<string>> => {
  if (tabsReady) await tabsReady;
  const ids = new Set<string>();
  for (const tab of pluginTabs) {
    ids.add(tab.id);
    if (isEngineTabId(tab.id)) ids.add(stripEngineTabPrefix(tab.id));
  }
  return ids;
};
