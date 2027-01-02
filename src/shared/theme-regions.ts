export const THEME_REGIONS_GLOBAL = "__DEGOOG_REGIONS__";
export const DEFAULT_PHONE_QUERY = "(max-width: 767px)";

export const REGION_NAMES = ["sidebar", "filters", "preview"] as const;
export type RegionName = (typeof REGION_NAMES)[number];

export interface RegionSpot {
  into: string;
  first?: boolean;
}

export interface RegionPlaces {
  desktop?: RegionSpot;
  phone?: RegionSpot;
}

export interface ThemeRegions {
  phoneQuery: string;
  places: Partial<Record<RegionName, RegionPlaces>>;
}

const _isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

const _spot = (value: unknown): RegionSpot | undefined => {
  if (typeof value === "string" && value.trim()) return { into: value.trim() };
  if (!_isRecord(value) || typeof value.into !== "string" || !value.into.trim()) return undefined;
  return { into: value.into.trim(), ...(value.first === true ? { first: true } : {}) };
};

const _places = (value: unknown): RegionPlaces | undefined => {
  if (!_isRecord(value)) return undefined;
  const desktop = _spot(value.desktop);
  const phone = _spot(value.phone);
  if (!desktop && !phone) return undefined;
  return { ...(desktop ? { desktop } : {}), ...(phone ? { phone } : {}) };
};

export const parseThemeRegions = (value: unknown): ThemeRegions | null => {
  if (!_isRecord(value)) return null;
  const places: ThemeRegions["places"] = {};
  for (const name of REGION_NAMES) {
    const found = _places(value[name]);
    if (found) places[name] = found;
  }
  const customQuery = typeof value.phoneQuery === "string" ? value.phoneQuery.trim() : "";
  if (!customQuery && Object.keys(places).length === 0) return null;
  return { phoneQuery: customQuery || DEFAULT_PHONE_QUERY, places };
};
