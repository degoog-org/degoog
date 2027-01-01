import { jsx } from "../../shared/ui/jsx-runtime";
import type { Props } from "../../shared/ui/tribute/types";
import type { OpenBox } from "../../shared/ui/toolkit/part";
import type { ExtensionSource } from "./context";
import type { PartModule } from "./run-part";

export const PART_TAG = "degoog-part";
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
  if (typeof module.default === "function") _modules.set(module.default, module);
};

export const boxesIn =
  (source: ExtensionSource): OpenBox =>
  (tag, props) => {
    const module = _modules.get(tag);
    if (!module) return undefined;
    const id = String(++_count);
    _waiting.set(id, { module, props, source });
    return jsx(PART_TAG, { [INSIDE]: id, children: jsx("div", { static: true }) });
  };

export const takeInside = (id: string | null): Inside | undefined => {
  const inside = _waiting.get(id ?? "");
  _waiting.delete(id ?? "");
  return inside;
};
