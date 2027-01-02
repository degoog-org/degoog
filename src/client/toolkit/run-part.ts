import type { Props } from "../../shared/ui/tribute/types";
import { clear, render } from "../../shared/ui/tribute/dom";
import { normalizeChildren } from "../../shared/ui/jsx-runtime";
import { expand } from "../../shared/ui/toolkit/part";
import { dropUnsafeLinks } from "../../shared/ui/toolkit/safe-links";
import {
  browserContext,
  type ExtensionSource,
  type PageContext,
} from "./context";
import { dressLikeCog } from "./header-look";
import { boxesIn } from "./inside";
import { watchedState, type State } from "./state";
import { warnOnce } from "../../shared/utils/warn-once";

type Cleanup = () => void;

export interface PartContext extends PageContext {
  el: HTMLElement;
  signal: AbortSignal;
  state: State;
}

export interface PartModule {
  default: (props: Props, ctx: PartContext) => unknown;
  mount?: (
    props: Props,
    ctx: PartContext,
  ) => void | Cleanup | Promise<void | Cleanup>;
}

export interface PartPlace {
  el: HTMLElement;
  box: Element;
  source: ExtensionSource;
  signal: AbortSignal;
  props: () => Props;
  leave: () => void;
}

export interface RunningPart {
  state: State;
  redraw: () => void;
}

export function runPart(
  { default: Component, mount }: PartModule,
  { el, box, source, signal, props, leave }: PartPlace,
): RunningPart {
  const openBox = boxesIn(source);
  const tell = (err: unknown): void =>
    console.error(`[extensions] ${source.folder}: a component stopped`, err);
  let isWaiting = false;
  let isDrawing = false;
  let isTouched = false;

  const draw = (isFirst = false): void => {
    isDrawing = true;
    try {
      const shown = normalizeChildren(
        expand(Component(props(), ctx), ctx, openBox),
      );
      dropUnsafeLinks(shown, (text) => warnOnce(`${source.folder}: ${text}`));
      if (isFirst) clear(box);
      render(shown, box);
      dressLikeCog(box);
    } finally {
      isDrawing = false;
    }
  };

  const drawSoon = (): void => {
    if (isWaiting) return;
    isWaiting = true;
    queueMicrotask(() => {
      isWaiting = false;
      if (signal.aborted) return;
      try {
        draw();
      } catch (err) {
        tell(err);
      }
    });
  };

  const onState = (): void => {
    if (isDrawing) return;
    isTouched = true;
    drawSoon();
  };

  const start = async (): Promise<void> => {
    try {
      draw(true);
      const cleanup = await mount?.(props(), ctx);
      if (!cleanup) return;
      if (signal.aborted) cleanup();
      else signal.addEventListener("abort", cleanup);
    } catch (err) {
      if (signal.aborted) return;
      tell(err);
      if (!isTouched) leave();
    }
  };

  const ctx: PartContext = {
    ...browserContext(source, signal),
    el,
    signal,
    state: watchedState(onState),
  };
  void start();
  return { state: ctx.state, redraw: drawSoon };
}
