import { asBoolean } from "../../utils/settings/plugin-settings";
import type { ServerSettingValue } from "../../utils/settings/server-settings";
import { booleanSetting, numberSetting } from "../../utils/settings/settings-schema";

export interface FaviconStoreConfig {
  enabled: boolean;
  maxAgeDays: number;
}

const FAVICON_STORE_MIN_AGE_DAYS = 1;
const FAVICON_STORE_MAX_AGE_DAYS = 3650;

export const faviconStoreConfig = (
  settings: Record<string, ServerSettingValue | undefined>,
): FaviconStoreConfig => ({
  enabled:
    asBoolean(settings.degoogIndexerEnabled) &&
    booleanSetting("degoogFaviconStoreEnabled", settings.degoogFaviconStoreEnabled),
  maxAgeDays: numberSetting("degoogFaviconStoreMaxAgeDays", settings.degoogFaviconStoreMaxAgeDays, {
    min: FAVICON_STORE_MIN_AGE_DAYS,
    max: FAVICON_STORE_MAX_AGE_DAYS,
  }),
});
