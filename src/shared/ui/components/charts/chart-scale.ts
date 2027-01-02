export type ChartPoint = [
  label: string | number,
  value: number | string | null | undefined,
];
export type ChartFormat = (value: number) => string;

export interface Mark {
  label: string;
  value: number | null;
  y: number;
}

export interface Scale {
  low: number;
  high: number;
  zero: number;
  marks: Mark[];
}

const AXIS_LETTERS = 44;
const SPACE_BETWEEN = 3;
const MIN_LABELS = 2;
const MANY_STEPS = 10;
const MILLION = 1e6;
const ZERO_ROOM = 12;
const MIDDLE = 50;

const _number = (value: ChartPoint[1]): number | null => {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};

const _short = (value: number): number => Math.round(value * 100) / 100;

export const scaleOf = (
  points: readonly ChartPoint[],
  fromZero: boolean,
): Scale | null => {
  const values = points.map(([, value]) => _number(value));
  const known = values.filter((value) => value !== null);
  if (known.length === 0) return null;
  const reach = (
    start: number,
    pick: (a: number, b: number) => number,
  ): number => known.reduce((a, b) => pick(a, b), start);
  const low = reach(fromZero ? 0 : known[0], Math.min);
  const high = reach(fromZero ? 0 : known[0], Math.max);
  const yOf = (value: number): number =>
    high === low
      ? fromZero
        ? 0
        : MIDDLE
      : _short(((value / 2 - low / 2) / (high / 2 - low / 2)) * 100);
  return {
    low,
    high,
    zero: yOf(Math.min(high, Math.max(low, 0))),
    marks: values.map((value, i) => ({
      label: String(points[i][0] ?? ""),
      value,
      y: value === null ? 0 : yOf(value),
    })),
  };
};

export const linePath = (marks: readonly Mark[]): string =>
  marks
    .map(({ value, y }, i) => {
      if (value === null) return "";
      const isNewLine = i === 0 || marks[i - 1].value === null;
      return `${isNewLine ? "M" : "L"}${i + 0.5} ${_short(100 - y)}`;
    })
    .join("");

export const isAlone = (marks: readonly Mark[], i: number): boolean =>
  marks[i].value !== null &&
  (marks[i - 1]?.value ?? null) === null &&
  (marks[i + 1]?.value ?? null) === null;

const _longest = (marks: readonly Mark[]): number =>
  marks.reduce((most, { label }) => Math.max(most, label.length), 0);

export const isTight = (marks: readonly Mark[]): boolean =>
  marks.length * _longest(marks) > AXIS_LETTERS;

export const showsZero = ({ low, high, zero }: Scale): boolean =>
  low < 0 && high > 0 && zero > ZERO_ROOM && zero < 100 - ZERO_ROOM;

export const shownLabels = (marks: readonly Mark[]): number[] => {
  const fitting = Math.max(
    MIN_LABELS,
    Math.floor(AXIS_LETTERS / (_longest(marks) + SPACE_BETWEEN)),
  );
  const last = marks.length - 1;
  if (marks.length <= fitting) return marks.map((_, i) => i);
  const even = last / (fitting - 1);
  if (even >= MANY_STEPS)
    return Array.from({ length: fitting }, (_, i) => Math.round(i * even));
  const step = Math.ceil(even);
  const shown = Array.from(
    { length: Math.floor(last / step) + 1 },
    (_, i) => i * step,
  );
  if (shown.length === 1) shown.push(last);
  return shown;
};

export const fullNumber: ChartFormat = (value) =>
  value.toLocaleString(
    undefined,
    Math.abs(value) < 1
      ? { maximumSignificantDigits: 3 }
      : { maximumFractionDigits: 2 },
  );

export const shortNumber: ChartFormat = (value) =>
  Math.abs(value) < MILLION
    ? fullNumber(value)
    : value.toLocaleString(undefined, {
        notation: "compact",
        maximumFractionDigits: 1,
      });
