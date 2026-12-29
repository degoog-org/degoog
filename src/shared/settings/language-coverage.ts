import { isRecord } from "../utils/is-record";
import { BASE_LANGUAGE, INSTANCE_LANGUAGES } from "./instance-language";

export type LanguageCoverage = Record<string, number>;

const _translatedKeys = (bank: unknown, prefix = ""): string[] => {
  if (!isRecord(bank)) return [];
  return Object.entries(bank).flatMap(([key, value]) => {
    const path = `${prefix}${key}`;
    if (isRecord(value)) return _translatedKeys(value, `${path}.`);
    return String(value).trim() ? [path] : [];
  });
};

export const languageCoverage = (
  sources: readonly Record<string, unknown>[],
): LanguageCoverage => {
  const keysOf = (code: string): string[] =>
    sources.flatMap((source, i) => _translatedKeys(source[code], `${i}:`));
  const base = keysOf(BASE_LANGUAGE);
  return Object.fromEntries(
    INSTANCE_LANGUAGES.map((code) => {
      const translated = new Set(keysOf(code));
      const covered = base.filter((key) => translated.has(key)).length;
      return [code, base.length ? Math.floor((covered / base.length) * 100) : 0];
    }),
  );
};
