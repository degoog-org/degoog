import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { BUILT_IN_THEME, THEME_COOKIE } from "../../../shared/settings/theme-choice";
import { getLocale } from "../../utils/net/hono";
import { getActiveTheme, getThemeById, type LoadedTheme } from "./registry";

export interface PageView {
  locale: string;
  theme: LoadedTheme | null;
}

export const pickTheme = async (c: Context): Promise<LoadedTheme | null> => {
  const picked = getCookie(c, THEME_COOKIE);
  if (picked === BUILT_IN_THEME) return null;
  return (picked ? getThemeById(picked) : null) ?? getActiveTheme();
};

export const getPageView = async (c: Context): Promise<PageView> => ({
  locale: await getLocale(c),
  theme: await pickTheme(c),
});
