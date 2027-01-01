const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;
const WEEK = 7 * DAY;
const UNITS = [[DAY, "day"], [HOUR, "hour"], [MINUTE, "minute"]] as const;

export type Moment = string | number | Date | null | undefined;

export const ago = (date: Moment, locale?: string): string => {
  const when = new Date(date || NaN);
  const passed = Date.now() - when.getTime();
  if (Number.isNaN(passed)) return "";
  const language = locale || undefined;
  if (passed >= WEEK) return when.toLocaleDateString(language, { month: "short", day: "numeric" });
  const [size, unit] = UNITS.find(([each]) => passed >= each) ?? [];
  if (!size || !unit) {
    return new Intl.RelativeTimeFormat(language, { numeric: "auto", style: "narrow" }).format(0, "second");
  }
  return new Intl.RelativeTimeFormat(language, { style: "narrow" }).format(-Math.floor(passed / size), unit);
};
