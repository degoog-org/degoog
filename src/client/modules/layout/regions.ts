import {
  DEFAULT_PHONE_QUERY,
  REGION_NAMES,
  THEME_REGIONS_GLOBAL,
  type RegionName,
  type ThemeRegions,
} from "../../../shared/theme-regions";
import { FILTER_BAR_ID } from "../filters/ids";

declare global {
  interface Window {
    [THEME_REGIONS_GLOBAL]?: ThemeRegions;
  }
}

const REGION_IDS: Record<RegionName, string> = {
  sidebar: "sidebar-col",
  filters: FILTER_BAR_ID,
  preview: "media-preview-panel",
};

const _homes = new Map<RegionName, Comment>();

const _regions = (): ThemeRegions | null => window[THEME_REGIONS_GLOBAL] ?? null;

const _phoneMedia = (): MediaQueryList =>
  window.matchMedia(_regions()?.phoneQuery ?? DEFAULT_PHONE_QUERY);

export const isPhoneLayout = (): boolean => _phoneMedia().matches;

const _hostOf = (selector: string): Element | null => {
  try {
    return document.querySelector(selector);
  } catch (err) {
    console.warn(`[regions] "${selector}" is not a valid selector`, err);
    return null;
  }
};

export const seatRegion = (name: RegionName, el: HTMLElement): boolean => {
  const home = _homes.get(name);
  if (!home) return false;
  const spot = _regions()?.places[name]?.[isPhoneLayout() ? "phone" : "desktop"];
  const host = spot ? _hostOf(spot.into) : null;
  if (!host || host === el || el.contains(host)) {
    if (home.nextSibling !== el) home.after(el);
    return true;
  }
  if (el.parentElement === host && (!spot?.first || host.firstElementChild === el)) return true;
  if (spot?.first) host.prepend(el);
  else host.append(el);
  return true;
};

function _seatAll(): void {
  for (const name of REGION_NAMES) {
    const el = document.getElementById(REGION_IDS[name]);
    if (el) seatRegion(name, el);
  }
}

function _openSidebarPanels(): void {
  document
    .querySelectorAll<HTMLElement>(`#${REGION_IDS.sidebar} .sidebar-accordion`)
    .forEach((panel) => {
      panel.classList.add("open");
      panel.querySelector(".sidebar-accordion-toggle")?.setAttribute("aria-expanded", "true");
    });
}

export function initRegions(): void {
  if (!_regions()) return;
  for (const name of REGION_NAMES) {
    const el = document.getElementById(REGION_IDS[name]);
    if (!el || _homes.has(name)) continue;
    const home = document.createComment(name);
    el.before(home);
    _homes.set(name, home);
  }
  _seatAll();
  _phoneMedia().addEventListener("change", () => {
    _seatAll();
    if (!isPhoneLayout()) _openSidebarPanels();
  });
}
