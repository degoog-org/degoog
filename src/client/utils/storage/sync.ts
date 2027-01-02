import { idbDel, idbGet, idbGetOrThrow, idbSet } from "./db";
import { syncJpegXlCookie } from "../app/jpeg-xl";
import { syncLanguageCookie } from "../app/language";
import { syncPostCookie } from "../app/post-cookie";
import { syncThemeCookie } from "../app/theme-choice";
import { saveSyncedDefaults } from "../settings/settings-api";
import { getStoredToken } from "../settings/settings-token";
import { SYNC_KEYS, isValidSyncValue } from "../../../shared/settings/sync";

declare global {
  interface Window {
    __DEGOOG_SYNCED_DEFAULTS__?: Record<string, unknown>;
  }
}

const _isMissing = (key: string): Promise<boolean> =>
  idbGetOrThrow<unknown>(key).then(
    (value) => value === null,
    () => false,
  );

const _fillMissing = async (): Promise<void> => {
  const defaults = window.__DEGOOG_SYNCED_DEFAULTS__;
  if (!defaults) return;
  try {
    for (const key of SYNC_KEYS) {
      const value = defaults[key];
      if (value === undefined || value === null) continue;
      if (!isValidSyncValue(key, value)) continue;
      if (!(await _isMissing(key))) continue;
      await idbSet(key, value);
    }
  } catch (err) {
    console.warn("[sync] could not apply synced defaults", err);
  }
};

export const applyDefaults = async (): Promise<void> => {
  await _fillMissing();
  await syncJpegXlCookie();
  await syncLanguageCookie();
  await syncThemeCookie();
  await syncPostCookie();
};

export const resetDefaults = async (
  keys: readonly string[],
): Promise<void> => {
  const defaults = window.__DEGOOG_SYNCED_DEFAULTS__ ?? {};
  for (const key of keys) {
    const value = defaults[key];
    if (value === undefined || value === null || !isValidSyncValue(key, value)) {
      await idbDel(key);
    } else {
      await idbSet(key, value);
    }
  }
  await syncJpegXlCookie();
  await syncPostCookie();
};

export const saveDefaults = async (): Promise<boolean> => {
  const blob: Record<string, unknown> = {};
  for (const key of SYNC_KEYS) {
    const value = await idbGet<unknown>(key);
    if (value !== null && value !== undefined) blob[key] = value;
  }
  return saveSyncedDefaults(blob, getStoredToken);
};
