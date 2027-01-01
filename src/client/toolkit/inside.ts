import { jsx } from "../../shared/ui/jsx-runtime";
import type { Props } from "../../shared/ui/tribute/types";
import { isPart, type OpenBox } from "../../shared/ui/toolkit/part";
import type { ExtensionSource } from "./context";
import { PART_TAG } from "./part-tag";
import type { PartModule } from "./run-part";

export const INSIDE = "data-inside";

export interface Inside {
  module: PartModule;
  props: Props;
  source: ExtensionSource;
}

const _modules = new Map<unknown, PartModule>();
const _waiting = new Map<string, Inside>();
let _count = 0;

export const keepPart = (module: PartModule): void => {
  if (typeof module.default === "function")
    _modules.set(module.default, module);
};

export const boxesIn =
  (source: ExtensionSource): OpenBox =>
  (tag, props) => {
    const module = _modules.get(tag);
    if (!module) return undefined;
    const id = String(++_count);
    _waiting.set(id, { module, props, source });
    return jsx(PART_TAG, {
      [INSIDE]: id,
      children: jsx("div", { static: true }),
    });
  };

export const insideOf = (shown: unknown, source: ExtensionSource): Inside => {
  const module = isPart(shown) ? _modules.get(shown.tag) : undefined;
  if (isPart(shown) && module) return { module, props: shown.props, source };
  return { module: { default: () => shown }, props: {}, source };
};

export const takeInside = (id: string | null): Inside | undefined => {
  const inside = _waiting.get(id ?? "");
  _waiting.delete(id ?? "");
  return inside;
};
