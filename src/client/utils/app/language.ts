import {
  BROWSER_LANGUAGE,
  LANGUAGE_COOKIE,
  isInstanceLanguage,
} from "../../../shared/settings/instance-language";
import { LANGUAGE_KEY } from "../../../shared/settings/sync";
import { idbDel, idbGetOrThrow, idbSet } from "../storage/db";

const COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

const _writeCookie = (code: string): void => {
  if (!code && !document.cookie.includes(LANGUAGE_COOKIE)) return;
  const maxAge = code ? COOKIE_MAX_AGE_SECONDS : 0;
  document.cookie = `${LANGUAGE_COOKIE}=${code}; path=/; max-age=${maxAge}; samesite=lax`;
};

const _savedLanguage = async (): Promise<string> => {
  const saved = await idbGetOrThrow<unknown>(LANGUAGE_KEY);
  return isInstanceLanguage(saved) ? saved : BROWSER_LANGUAGE;
};

export const readLanguage = async (): Promise<string> => {
  try {
    return await _savedLanguage();
  } catch (err) {
    console.warn("[language] could not read the preference", err);
    return BROWSER_LANGUAGE;
  }
};

export async function saveLanguage(code: string): Promise<void> {
  if (code) await idbSet(LANGUAGE_KEY, code);
  else await idbDel(LANGUAGE_KEY);
  _writeCookie(code);
}

export async function syncLanguageCookie(): Promise<void> {
  try {
    _writeCookie(await _savedLanguage());
  } catch (err) {
    console.warn("[language] could not sync the preference", err);
  }
}
