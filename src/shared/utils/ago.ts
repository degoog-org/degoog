import { toLanguageTag } from "./language-tag";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const UNITS = [
  [DAY, "day"],
  [HOUR, "hour"],
  [MINUTE, "minute"],
] as const;

const DAY_ONLY = { month: "short", day: "numeric" } as const;
const WITH_YEAR = { ...DAY_ONLY, year: "numeric" } as const;

export type Moment = string | number | Date | null | undefined;

const _isThisYear = (when: Date): boolean =>
  when.getFullYear() === new Date().getFullYear();

export const ago = (date: Moment, locale?: string): string => {
  const when = new Date(date || NaN);
  const passed = Date.now() - when.getTime();
  if (Number.isNaN(passed)) return "";
  const language = toLanguageTag(locale);
  if (passed >= WEEK)
    return when.toLocaleDateString(
      language,
      _isThisYear(when) ? DAY_ONLY : WITH_YEAR,
    );
  const [size, unit] = UNITS.find(([each]) => passed >= each) ?? [];
  if (!size || !unit) {
    return new Intl.RelativeTimeFormat(language, {
      numeric: "auto",
      style: "narrow",
    }).format(0, "second");
  }
  return new Intl.RelativeTimeFormat(language, { style: "narrow" }).format(
    -Math.floor(passed / size),
    unit,
  );
};
