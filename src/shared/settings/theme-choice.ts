export const THEME_COOKIE = "degoog-theme";
export const INSTANCE_THEME = "";
export const BUILT_IN_THEME = "built-in";

export interface ThemeListing {
  id: string;
  name: string;
  description: string;
  configurable: boolean;
  thumbnail: string | null;
}

export interface ThemesResponse {
  themes: ThemeListing[];
  activeId: string | null;
}
