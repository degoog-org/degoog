import {
  BROWSER_LANGUAGE,
  LANGUAGE_COOKIE,
  isInstanceLanguage,
} from "../../../shared/settings/instance-language";
import { LANGUAGE_KEY } from "../../../shared/settings/sync";
import { idbDel, idbGetOrThrow, idbSet } from "../storage/db";
import { writePreferenceCookie } from "../storage/preference-cookie";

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
  writePreferenceCookie(LANGUAGE_COOKIE, code);
}

export async function syncLanguageCookie(): Promise<void> {
  try {
    writePreferenceCookie(LANGUAGE_COOKIE, await _savedLanguage());
  } catch (err) {
    console.warn("[language] could not sync the preference", err);
  }
}
