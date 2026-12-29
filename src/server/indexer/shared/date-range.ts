import type { SearchResult } from "../../../shared/search-types";
import type { TimeFilter } from "../../types/search";
import { isPublishDate } from "../../utils/parsing/snippet-date";

export interface DateRange {
  from?: string;
  to?: string;
  finerThanDays?: boolean;
}

const DAY_MS = 86_400_000;

const DAYS_BACK: Readonly<Partial<Record<TimeFilter, number>>> = {
  day: 1,
  week: 7,
  month: 31,
  year: 366,
};

const _isoDay = (at: number): string => new Date(at).toISOString().slice(0, 10);

export const dateRangeOf = (
  timeFilter: string | undefined,
  dateFrom?: string,
  dateTo?: string,
): DateRange | null => {
  if (timeFilter === "custom") {
    return dateFrom || dateTo ? { from: dateFrom || undefined, to: dateTo || undefined } : null;
  }
  if (timeFilter === "hour") return { finerThanDays: true };
  const back = DAYS_BACK[timeFilter as TimeFilter];
  return back === undefined ? null : { from: _isoDay(Date.now() - back * DAY_MS) };
};

export const publishedWithin = (result: SearchResult, range: DateRange): boolean => {
  const day = result.publishedAt;
  if (range.finerThanDays || !day || !isPublishDate(day)) return false;
  return (!range.from || day >= range.from) && (!range.to || day <= range.to);
};
