import { Fragment, jsx as coreJsx } from "../../../shared/ui/jsx-runtime";
import type { Child, FragmentNode, Props } from "../../../shared/ui/tribute/types";
import { tellForgottenReturn } from "./forgotten-return";
import type { ToolkitContext } from "./types";

const PART = Symbol("degoog.part");

type Tag = string | ((props: Props, ctx: ToolkitContext) => unknown);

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

const _open = async ({ tag, props, key }: Part, ctx: ToolkitContext): Promise<unknown> => {
  const names = Object.keys(props);
  const values = await Promise.all(names.map((name) => _settle(props[name], ctx)));
  const settled = Object.fromEntries(names.map((name, i) => [name, values[i]])) as Props;
  if (typeof tag === "string") return coreJsx(tag, settled, key);
  if (typeof tag !== "function") {
    throw new TypeError(`<${String(tag)}> is not a component. Is its import spelled right?`);
  }
  const shown = await tag(settled, ctx);
  tellForgottenReturn(shown, ctx.pluginId, `<${tag.name}>`);
  return _settle(shown, ctx);
};

const _settle = async (given: unknown, ctx: ToolkitContext): Promise<unknown> => {
  const value = await given;
  if (Array.isArray(value)) return Promise.all(value.map((each) => _settle(each, ctx)));
  return isPart(value) ? _open(value, ctx) : value;
};

export const toNode = async (value: unknown, ctx: ToolkitContext): Promise<FragmentNode> =>
  Fragment({ children: (await _settle(value, ctx)) as Child });
