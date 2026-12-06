import type { EngineTiming } from "../../../../shared/search-types";
import {
  type EngineTimingWithPage,
  mergeEngineTimings,
} from "./engine-stats";

interface PageTimings {
  seq: number;
  pages: Map<number, EngineTiming[]>;
}

let store: PageTimings | null = null;

const _rowKey = (timing: EngineTiming): string => timing.id || timing.name;

const _current = (seq: number): PageTimings => {
  if (!store || store.seq !== seq) store = { seq, pages: new Map() };
  return store;
};

export const ensurePageTimings = (
  seq: number,
  page: number,
  cumulative: EngineTimingWithPage[],
): void => {
  const current = _current(seq);
  if (current.pages.has(page)) return;
  current.pages.set(
    page,
    cumulative.map(({ failedPage: _failedPage, ...timing }) => ({ ...timing })),
  );
};

export const recordPageTimings = (
  seq: number,
  page: number,
  timings: EngineTiming[],
): void => {
  _current(seq).pages.set(
    page,
    timings.map((timing) => ({ ...timing })),
  );
};

export const replacePageTiming = (
  seq: number,
  page: number,
  timing: EngineTiming,
): void => {
  const current = _current(seq);
  const key = _rowKey(timing);
  const timings = current.pages.get(page) ?? [];
  const index = timings.findIndex((stored) => _rowKey(stored) === key);
  current.pages.set(
    page,
    index >= 0
      ? timings.map((stored, i) => (i === index ? { ...timing } : stored))
      : [...timings, { ...timing }],
  );
};

export const aggregatePageTimings = (seq: number): EngineTimingWithPage[] =>
  [..._current(seq).pages.entries()]
    .sort(([left], [right]) => left - right)
    .reduce<EngineTimingWithPage[]>(
      (merged, [page, timings]) => mergeEngineTimings(merged, timings, page),
      [],
    );

export const completePageTimings = (
  seq: number,
  page: number,
  timings: EngineTiming[],
): EngineTimingWithPage[] => {
  recordPageTimings(seq, page, timings);
  return aggregatePageTimings(seq);
};
