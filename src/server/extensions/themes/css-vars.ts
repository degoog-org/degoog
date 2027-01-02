import type { SettingField } from "../../../shared/settings/setting-field";
import type { SettingValue } from "../../utils/settings/plugin-settings";

export interface CssVarTarget {
  name: string;
  unit?: string;
}

export type CssVarsFromSettings = Record<string, string | CssVarTarget>;

const VAR_NAME = /^--[\w-]+$/;
const UNIT = /^(?:%|[a-z]{1,5})$/i;
const NUMBER = /^-?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i;
const SAFE_VALUE = /^[\w\s#%.,()+-]+$/;
const FETCHES = /\b(?:url|src|image|image-set)\s*\(/i;
const NUMERIC_TYPES = new Set(["range", "number"]);

const _isBalanced = (value: string): boolean => {
  let depth = 0;
  for (const char of value) {
    if (char === "(") depth += 1;
    if (char === ")") depth -= 1;
    if (depth < 0) return false;
  }
  return depth === 0;
};

const _isSafe = (value: string): boolean =>
  SAFE_VALUE.test(value) && !FETCHES.test(value) && _isBalanced(value);

const _clamp = (value: string, field: SettingField): string => {
  const bounds = [field.min, field.max].map((bound) =>
    bound === undefined || bound === "" ? NaN : Number(bound),
  );
  const [min, max] = bounds;
  let next = Number(value);
  if (!Number.isNaN(min)) next = Math.max(min, next);
  if (!Number.isNaN(max)) next = Math.min(max, next);
  return String(next);
};

const _valid = (value: string, field: SettingField | undefined): string | null => {
  if (!value) return null;
  if (field && NUMERIC_TYPES.has(field.type)) {
    return NUMBER.test(value) && Number.isFinite(Number(value)) ? _clamp(value, field) : null;
  }
  return _isSafe(value) ? value : null;
};

const _text = (value: unknown): string =>
  typeof value === "string" || typeof value === "number" ? String(value).trim() : "";

const _pick = (stored: unknown, field: SettingField | undefined): string | null =>
  _valid(_text(stored), field) ??
  _valid(_text(field?.default), field) ??
  (field?.type === "select" ? _valid(_text(field.options?.[0]), field) : null);

const _withUnit = (value: string, unit: string | undefined): string =>
  unit && UNIT.test(unit) && NUMBER.test(value) ? `${value}${unit}` : value;

export const buildThemeCssVars = (
  mapping: CssVarsFromSettings | undefined,
  schema: SettingField[],
  stored: Record<string, SettingValue>,
): string => {
  if (!mapping) return "";
  const lines = Object.entries(mapping).flatMap(([key, target]) => {
    const { name, unit }: Partial<CssVarTarget> =
      typeof target === "string" ? { name: target } : (target ?? {});
    if (typeof name !== "string" || !VAR_NAME.test(name)) return [];
    const value = _pick(stored[key], schema.find((field) => field.key === key));
    return value === null ? [] : [`${name}:${_withUnit(value, unit)}`];
  });
  return lines.length > 0 ? `:root{${lines.join(";")}}` : "";
};
