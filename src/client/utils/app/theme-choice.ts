import {
  BUILT_IN_THEME,
  INSTANCE_THEME,
  THEME_COOKIE,
  type ThemeListing,
  type ThemesResponse,
} from "../../../shared/settings/theme-choice";
import { THEME_CHOICE_KEY } from "../../../shared/settings/sync";
import { getBase } from "../net/base-url";
import { idbDel, idbGetOrThrow, idbSet } from "../storage/db";
import { writePreferenceCookie } from "../storage/preference-cookie";

const BUILT_IN_THUMBNAIL = "/public/images/built-in-theme.webp";

export interface ThemeOption {
  id: string;
  name: string;
  description: string;
  thumbnail: string | null;
  isDefault: boolean;
  isActive: boolean;
}

export interface ThemesApi {
  list: () => Promise<ThemeOption[]>;
  set: (id: string) => Promise<void>;
}

const _savedChoice = async (): Promise<string> => {
  const saved = await idbGetOrThrow<unknown>(THEME_CHOICE_KEY);
  return typeof saved === "string" ? saved : INSTANCE_THEME;
};

export const readThemeChoice = async (): Promise<string> => {
  try {
    return await _savedChoice();
  } catch (err) {
    console.warn("[theme] could not read the chosen theme", err);
    return INSTANCE_THEME;
  }
};

export async function saveThemeChoice(id: string): Promise<void> {
  if (id) await idbSet(THEME_CHOICE_KEY, id);
  else await idbDel(THEME_CHOICE_KEY);
  writePreferenceCookie(THEME_COOKIE, id);
}

export async function syncThemeCookie(): Promise<void> {
  try {
    writePreferenceCookie(THEME_COOKIE, await _savedChoice());
  } catch (err) {
    console.warn("[theme] could not sync the chosen theme", err);
  }
}

const _builtIn = (): Omit<ThemeListing, "configurable"> => {
  const t = window.scopedT("core");
  return {
    id: BUILT_IN_THEME,
    name: t("settings-page.extensions.built-in-theme-name"),
    description: t("settings-page.extensions.built-in-theme-desc"),
    thumbnail: BUILT_IN_THUMBNAIL,
  };
};

export const listThemeOptions = async (): Promise<ThemeOption[]> => {
  const res = await fetch(`${getBase()}/api/themes`);
  if (!res.ok) throw new Error(`themes HTTP ${res.status}`);
  const { themes, activeId } = (await res.json()) as ThemesResponse;
  const listed = [_builtIn(), ...themes];
  const defaultId = activeId ?? BUILT_IN_THEME;
  const saved = await readThemeChoice();
  const activeOne = listed.some((theme) => theme.id === saved) ? saved : defaultId;
  return listed
    .map(({ id, name, description, thumbnail }) => ({
      id: id === defaultId ? INSTANCE_THEME : id,
      name,
      description,
      thumbnail: thumbnail && `${getBase()}${thumbnail}`,
      isDefault: id === defaultId,
      isActive: id === activeOne,
    }))
    .sort((a, b) => Number(b.isDefault) - Number(a.isDefault));
};

export async function applyThemeChoice(id: string): Promise<void> {
  await saveThemeChoice(id);
  window.location.reload();
}

const _api: ThemesApi = { list: listThemeOptions, set: applyThemeChoice };

export function exposeThemesApi(): void {
  window.degoog = { ...(window.degoog ?? {}), themes: _api };
}
