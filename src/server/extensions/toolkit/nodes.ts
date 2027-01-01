import { Fragment, jsx as coreJsx } from "../../../shared/ui/jsx-runtime";
import type { Child, FragmentNode, Props } from "../../../shared/ui/tribute/types";
import { componentOf, isPart, type Part } from "../../../shared/ui/toolkit/part";
import { clientPartOf, openClientPart } from "./client-part";
import { tellForgottenReturn } from "./forgotten-return";
import type { ToolkitContext } from "./types";

const WITHOUT_SCRIPTS = "noscript";

const _open = async ({ tag, props, key }: Part, ctx: ToolkitContext & { nojs?: boolean }): Promise<unknown> => {
  if (tag === WITHOUT_SCRIPTS && ctx.nojs) return _settle(props.children, ctx);
  const clientPart = clientPartOf(tag);
  if (clientPart) return openClientPart(clientPart, props, ctx);
  const names = Object.keys(props);
  const values = await Promise.all(names.map((name) => _settle(props[name], ctx)));
  const settled = Object.fromEntries(names.map((name, i) => [name, values[i]])) as Props;
  if (typeof tag === "string") return coreJsx(tag, settled, key);
  const component = componentOf<ToolkitContext>(tag);
  const shown = await component(settled, ctx);
  tellForgottenReturn(shown, ctx.pluginId, `<${component.name}>`);
  return _settle(shown, ctx);
};

const _settle = async (given: unknown, ctx: ToolkitContext): Promise<unknown> => {
  const value = await given;
  if (Array.isArray(value)) return Promise.all(value.map((each) => _settle(each, ctx)));
  return isPart(value) ? _open(value, ctx) : value;
};

export const toNode = async (value: unknown, ctx: ToolkitContext): Promise<FragmentNode> =>
  Fragment({ children: (await _settle(value, ctx)) as Child });
