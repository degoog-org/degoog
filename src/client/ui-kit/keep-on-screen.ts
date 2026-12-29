import { visibleArea } from "./keyboard";
import { onTarget, type Target } from "./targets";

export interface KeepOnScreenOptions {
  gap?: number;
  min?: number;
  flip?: boolean;
  floor?: () => number;
}

const DEFAULT_GAP = 12;
const DEFAULT_MIN = 112;

export const seatMenu = (
  menu: { top: number; height: number },
  area: { top: number; bottom: number },
  anchorHeight: number,
  options: { gap: number; min: number; flip: boolean },
): { above: boolean; room: number } => {
  const below = area.bottom - options.gap - menu.top;
  const over = menu.top - anchorHeight - area.top - options.gap;
  const above = options.flip && menu.height > below && over >= menu.height;
  return { above, room: Math.max(options.min, above ? over : below) };
};

const _live = new Set<HTMLElement>();
const _refit = new WeakMap<HTMLElement, () => void>();

function _refitAll(event: Event): void {
  for (const menu of _live) {
    if (event.target instanceof Node && menu.contains(event.target)) continue;
    if (menu.isConnected) _refit.get(menu)?.();
    else _live.delete(menu);
  }
}

let _listening = false;

function _listen(): void {
  if (_listening) return;
  _listening = true;
  window.addEventListener("scroll", _refitAll, { passive: true, capture: true });
  window.addEventListener("resize", _refitAll);
  window.visualViewport?.addEventListener("resize", _refitAll);
}

function _attach(menu: HTMLElement, options: KeepOnScreenOptions): void {
  const { gap = DEFAULT_GAP, min = DEFAULT_MIN, flip = false, floor } = options;
  let queued = false;

  const fit = (): void => {
    queued = false;
    if (!menu.offsetHeight) return;
    const at = menu.scrollTop;
    menu.removeAttribute("data-above");
    menu.style.removeProperty("--menu-room");
    menu.style.maxHeight = "";
    const box = menu.getBoundingClientRect();
    const area = visibleArea();
    const bottom = Math.min(area.bottom, floor?.() ?? area.bottom);
    const anchor = menu.parentElement?.getBoundingClientRect().height ?? 0;
    const seat = seatMenu(box, { top: area.top, bottom }, anchor, { gap, min, flip });
    menu.toggleAttribute("data-above", seat.above);
    menu.style.setProperty("--menu-room", `${seat.room}px`);
    if (box.height > seat.room) menu.style.maxHeight = `${seat.room}px`;
    menu.scrollTop = at;
  };

  const queue = (): void => {
    _live.add(menu);
    if (queued) return;
    queued = true;
    requestAnimationFrame(fit);
  };

  _refit.set(menu, queue);
  _listen();
  new ResizeObserver(queue).observe(menu);
}

export const keepOnScreen = (target: Target, options: KeepOnScreenOptions = {}): void =>
  onTarget(target, (menu) => {
    if (_refit.has(menu)) return;
    _attach(menu, options);
  });
