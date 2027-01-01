export const RANGE_ATTR = "data-degoog-range";
export const NUMBER_ATTR = "data-degoog-number";
export const CLEAR_ATTR = "data-degoog-clear";
export const FILLED = "--degoog-filled";

export const filledPart = (
  value: unknown,
  min: unknown,
  max: unknown,
): number => {
  const part = (Number(value) - Number(min)) / (Number(max) - Number(min));
  return Number.isFinite(part) ? Math.min(1, Math.max(0, part)) : 0;
};
