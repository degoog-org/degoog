import { Fragment, jsx as coreJsx } from "../../../shared/ui/jsx-runtime";
import type {
  Child,
  FragmentNode,
  Props,
} from "../../../shared/ui/tribute/types";
import {
  componentOf,
  isEntry,
  isPart,
  type Part,
} from "../../../shared/ui/toolkit/part";
import { clientPartOf, openClientPart } from "./client-part";
import { tellForgottenReturn } from "./forgotten-return";
import type { ToolkitContext } from "./types";

const WITHOUT_SCRIPTS = "noscript";

const _inside = async (props: Props, ctx: ToolkitContext): Promise<Props> =>
  Object.fromEntries(
    await Promise.all(
      Object.entries(props).map(async ([name, value]) => [
        name,
        await _settle(value, ctx),
      ]),
    ),
  ) as Props;

const _open = async (
  { tag, props, key }: Part,
  ctx: ToolkitContext & { nojs?: boolean },
): Promise<unknown> => {
  if (tag === WITHOUT_SCRIPTS && ctx.nojs) return _settle(props.children, ctx);
  const clientPart = clientPartOf(tag);
  if (clientPart) return openClientPart(clientPart, props, ctx);
  const settled = await _inside(props, ctx);
  if (typeof tag === "string") return coreJsx(tag, settled, key);
  const component = componentOf<ToolkitContext>(tag);
  const shown = await component(settled, ctx);
  tellForgottenReturn(shown, ctx.pluginId, `<${component.name}>`);
  return _settle(shown, ctx);
};

const _settle = async (
  given: unknown,
  ctx: ToolkitContext,
): Promise<unknown> => {
  const value = await given;
  if (Array.isArray(value))
    return Promise.all(value.map((each) => _settle(each, ctx)));
  if (isPart(value)) return _open(value, ctx);
  return isEntry(value) ? _inside(value, ctx) : value;
};

export const toNode = async (
  value: unknown,
  ctx: ToolkitContext,
): Promise<FragmentNode> =>
  Fragment({ children: (await _settle(value, ctx)) as Child });
