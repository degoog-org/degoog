import { resolve } from "path";
import { jsx as coreJsx } from "../../../shared/ui/jsx-runtime";
import type { Child, Props, VNode } from "../../../shared/ui/tribute/types";
import { expand, type OpenBox } from "../../../shared/ui/toolkit/part";
import { getPluginNamespace } from "../../utils/extension-support/plugin-assets";
import { scriptVersion } from "../../utils/net/asset-version";
import { clientFile } from "./client-script";
import { tellForgottenReturn } from "./forgotten-return";
import { secretIn } from "./secrets";
import type { ToolkitContext } from "./types";

const ELEMENT = "degoog-part";

type Component = (props: Props, ctx: object) => unknown;

interface ClientPart {
  folder: string;
  dir: string;
  name: string;
  component: Component;
}

const _parts = new Map<unknown, ClientPart>();

export function keepClientPart(
  module: { default?: unknown },
  place: Omit<ClientPart, "component">,
): void {
  for (const [tag, { dir, name }] of _parts) {
    if (dir === place.dir && name === place.name) _parts.delete(tag);
  }
  if (typeof module.default === "function") {
    _parts.set(module.default, {
      ...place,
      component: module.default as Component,
    });
  }
}

export const clientPartOf = (tag: unknown): ClientPart | undefined =>
  _parts.get(tag);

export const partNames = (dir: string): string[] =>
  [..._parts.values()]
    .filter((part) => part.dir === resolve(dir))
    .map(({ name }) => name);

const _isPlain = (value: unknown): boolean => {
  if (value === null || ["string", "number", "boolean"].includes(typeof value))
    return true;
  if (Array.isArray(value)) return value.every(_isPlain);
  return (
    typeof value === "object" &&
    [Object.prototype, null].includes(Object.getPrototypeOf(value)) &&
    Object.getOwnPropertySymbols(value).length === 0 &&
    Object.values(value).every((each) => each === undefined || _isPlain(each))
  );
};

const _asData = (props: Props, name: string, ctx: ToolkitContext): string => {
  const wrong = Object.keys(props).find(
    (key) => props[key] !== undefined && !_isPlain(props[key]),
  );
  if (wrong)
    throw new TypeError(
      `${name}: ${wrong} has to be plain data, because the browser gets it too`,
    );
  const data = JSON.stringify(props);
  const secret = secretIn(data, ctx);
  if (secret)
    throw new TypeError(
      `${name}: the setting "${secret}" is secret, so it can't go to the browser`,
    );
  return data;
};

const _onlyInBrowser = (name: string) => (): never => {
  throw new TypeError(
    `${name}() only works in the browser. Call it in mount() or in onClick`,
  );
};

const _context = ({ t, ago, routeUrl, file }: ToolkitContext): object => ({
  t,
  ago,
  routeUrl,
  file,
  state: {},
  api: _onlyInBrowser("api"),
  post: _onlyInBrowser("post"),
  onSearch: _onlyInBrowser("onSearch"),
  onSearchButton: _onlyInBrowser("onSearchButton"),
  show: _onlyInBrowser("show"),
});

const _draw = (part: ClientPart, props: Props, ctx: ToolkitContext): Child => {
  const forPart = _context(ctx);
  const shown = part.component(props, forPart);
  tellForgottenReturn(shown, part.folder, part.name);
  return expand(shown, forPart, _boxesIn(ctx));
};

const _boxesIn =
  (ctx: ToolkitContext): OpenBox =>
  (tag, props) => {
    const part = clientPartOf(tag);
    return part && coreJsx(ELEMENT, { children: _draw(part, props, ctx) });
  };

const _versioned = async ({ folder, dir, name }: ClientPart): Promise<string> =>
  `${folder}/${name}?v=${scriptVersion(folder, await clientFile(dir, name))}`;

export const openClientPart = async (
  part: ClientPart,
  props: Props,
  ctx: ToolkitContext & { nojs?: boolean },
): Promise<VNode | null> => {
  if (ctx.nojs) return null;
  const data = _asData(props, part.name, ctx);
  return coreJsx(ELEMENT, {
    "data-part": await _versioned(part),
    "data-props": data,
    "data-t": getPluginNamespace(part.folder),
    children: _draw(part, props, ctx),
  });
};
