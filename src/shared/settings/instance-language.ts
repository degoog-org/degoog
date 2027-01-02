export const INSTANCE_LANGUAGE_NAMES: Readonly<Record<string, string>> = Object.freeze({
  ar: "العربية",
  "de-DE": "Deutsch",
  "en-US": "English",
  "fr-FR": "Français",
  he: "עברית",
  id: "Bahasa Indonesia",
  it: "Italiano",
  "pt-BR": "Português (Brasil)",
  "sv-SE": "Svenska",
  tr: "Türkçe",
  "zh-CN": "简体中文",
  "zh-TW": "繁體中文",
});

export const INSTANCE_LANGUAGES: readonly string[] = Object.freeze(
  Object.keys(INSTANCE_LANGUAGE_NAMES),
);

export const BROWSER_LANGUAGE = "";

export const INSTANCE_LANGUAGE_VALUES: readonly string[] = Object.freeze([
  BROWSER_LANGUAGE,
  ...INSTANCE_LANGUAGES,
]);

export const BASE_LANGUAGE = "en-US";

export const LANGUAGE_COOKIE = "degoog-language";

export const isInstanceLanguage = (value: unknown): value is string =>
  typeof value === "string" && INSTANCE_LANGUAGES.includes(value);
