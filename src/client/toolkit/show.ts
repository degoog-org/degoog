import type { ExtensionSource } from "./context";
import { PART_TAG } from "./part-tag";
import type { State } from "./state";

export interface Shown {
  el: HTMLElement;
  state: State;
  remove: () => void;
}

interface ShowsParts {
  show: (shown: unknown, place: Element, source: ExtensionSource) => Shown;
}

export type Show = (shown: unknown, place?: Element) => Shown;

export const showFor =
  (source: ExtensionSource, signal?: AbortSignal): Show =>
  (shown, place = document.body) => {
    const parts = customElements.get(PART_TAG) as unknown as
      | ShowsParts
      | undefined;
    if (!parts)
      throw new TypeError("show() takes a component, such as show(<Panel />)");
    const part = parts.show(shown, place, source);
    signal?.addEventListener("abort", part.remove, { once: true });
    return part;
  };
