import { jsx as coreJsx } from "../jsx-runtime";
import { isNode } from "../tribute/mark";
import type { Child, Props } from "../tribute/types";

const PART = Symbol("degoog.part");

export type Tag = string | ((props: Props, ctx: never) => unknown);

export interface Part {
  [PART]: true;
  tag: Tag;
  props: Props;
  key?: string | number;
}

export const jsx = (tag: Tag, props: Props, key?: string | number): Part => ({
  [PART]: true,
  tag,
  props,
  key,
});

export const isPart = (value: unknown): value is Part =>
  typeof value === "object" && value !== null && PART in value;

export const componentOf = <C>(tag: Tag): ((props: Props, ctx: C) => unknown) => {
  if (typeof tag === "function") return tag as (props: Props, ctx: C) => unknown;
  throw new TypeError(`<${String(tag)}> is not a component. Is its import spelled right?`);
};

export type OpenBox = (tag: Tag, props: Props) => Child | undefined;

const _keyed = (shown: Child, key: Part["key"]): Child => {
  if (key !== undefined && isNode(shown) && shown.k === "el") shown.key = String(key);
  return shown;
};

export const expand = (value: unknown, ctx: unknown, openBox: OpenBox = () => undefined): Child => {
  if (Array.isArray(value)) return value.map((each) => expand(each, ctx, openBox));
  if (value instanceof Promise) {
    throw new TypeError("A component in the browser can't be async. Load in mount() and keep it in state");
  }
  if (!isPart(value)) return value as Child;
  const { tag, props, key } = value;
  const entries = Object.entries(props).map(([name, prop]) => [name, expand(prop, ctx, openBox)]);
  const settled = Object.fromEntries(entries) as Props;
  if (typeof tag === "string") return coreJsx(tag, settled, key);
  const shown = openBox(tag, settled) ?? expand(componentOf(tag)(settled, ctx), ctx, openBox);
  return _keyed(shown, key);
};
