import type { Props } from "../../shared/ui/tribute/types";
import { clear } from "../../shared/ui/tribute/dom";
import { INSIDE, PART_TAG, takeInside, type Inside } from "./inside";
import { runPart, type PartModule } from "./run-part";

export * from "../../shared/ui/toolkit/components";
export { jsx, jsx as jsxs, jsx as jsxDEV } from "../../shared/ui/toolkit/part";
export { keepPart } from "./inside";

const HOME = new URL(".", import.meta.url);

class PartElement extends HTMLElement {
  static observedAttributes = [INSIDE];

  private _running: AbortController | null = null;
  private _inside?: Inside;
  private _redraw?: () => void;

  attributeChangedCallback(_name: string, _old: string | null, id: string | null): void {
    this._inside = takeInside(id) ?? this._inside;
    this._redraw?.();
  }

  connectedCallback(): void {
    if (this._running) return;
    if (this._inside) this._runInside(this._inside);
    else if (this.dataset.part) void this._run(this.dataset.part);
  }

  disconnectedCallback(): void {
    queueMicrotask(() => {
      if (this.isConnected) return;
      this._running?.abort();
      this._running = null;
      this._redraw = undefined;
    });
  }

  private _runInside({ module, source }: Inside): void {
    const { signal } = (this._running = new AbortController());
    const box = this.firstElementChild ?? this;
    this._redraw = runPart(module, {
      el: this,
      box,
      source,
      signal,
      props: () => this._inside?.props ?? {},
      leave: () => clear(box),
    });
  }

  private async _run(part: string): Promise<void> {
    const { signal } = (this._running = new AbortController());
    const { props = "{}", t: namespace = "" } = this.dataset;
    try {
      const { href, pathname } = new URL(part, HOME);
      if (!href.startsWith(HOME.href)) throw new TypeError("a part has to come from an extension");
      const module = (await import(href)) as PartModule;
      const [folder] = pathname.slice(HOME.pathname.length).split("/");
      const source = { base: HOME.pathname.replace(/\/extensions\/$/, ""), folder, namespace };
      const given = JSON.parse(props) as Props;
      if (signal.aborted) return;
      runPart(module, { el: this, box: this, source, signal, props: () => given, leave: () => this.remove() });
    } catch (err) {
      if (signal.aborted) return;
      console.error(`[extensions] ${part.split("?")[0]} could not start`, err);
      this.remove();
    }
  }
}

customElements.define(PART_TAG, PartElement);
