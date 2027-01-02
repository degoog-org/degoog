import { reveal } from "./reveal";
import { onTarget, type Target } from "./targets";

export interface FadeOptions {
  size?: number;
  mask?: boolean;
  follow?: string;
}

const DEFAULT_SIZE = 24;
const FOLLOWED = ["class", "aria-pressed", "aria-selected", "style", "hidden"];

export const edgesOf = (
  at: number,
  shown: number,
  total: number,
  size: number,
): { start: number; end: number } => {
  const before = Math.abs(at);
  const after = total - shown - before;
  const cut = (hidden: number): number => (hidden > 1 ? Math.min(size, hidden) : 0);
  return { start: cut(before), end: cut(after) };
};

const _axisOf = (el: HTMLElement): "x" | "y" =>
  el.scrollHeight > el.clientHeight + 1 && /auto|scroll/.test(getComputedStyle(el).overflowY)
    ? "y"
    : "x";

function _paint(el: HTMLElement, size: number): void {
  const axis = _axisOf(el);
  const { start, end } =
    axis === "y"
      ? edgesOf(el.scrollTop, el.clientHeight, el.scrollHeight, size)
      : edgesOf(el.scrollLeft, el.clientWidth, el.scrollWidth, size);
  const fade = start && end ? "both" : start ? "start" : end ? "end" : "";
  if (el.dataset.fadeAxis !== axis) el.dataset.fadeAxis = axis;
  if (fade && el.dataset.fade !== fade) el.dataset.fade = fade;
  else if (!fade) delete el.dataset.fade;
  el.style.setProperty("--fade-start", `${start}px`);
  el.style.setProperty("--fade-end", `${end}px`);
}

function _attach(el: HTMLElement, options: FadeOptions): void {
  const { size = DEFAULT_SIZE, mask = true, follow } = options;
  if (mask) el.classList.add("degoog-fade-edges");
  let followed: HTMLElement | null = null;
  const update = (): void => {
    const next = follow ? el.querySelector<HTMLElement>(follow) : null;
    if (next !== followed && el.clientWidth) {
      followed = next;
      reveal(next, { scroller: el, align: "center" });
    }
    _paint(el, size);
  };
  const sizes = new ResizeObserver(update);
  const measure = (): void => {
    [el, ...el.children].forEach((part) => sizes.observe(part));
    update();
  };
  new MutationObserver(measure).observe(el, {
    childList: true,
    subtree: true,
    ...(follow ? { attributes: true, attributeFilter: FOLLOWED } : {}),
  });
  el.addEventListener("scroll", () => _paint(el, size), { passive: true });
  measure();
}

const _attached = new WeakSet<HTMLElement>();

export const fadeEdges = (target: Target, options: FadeOptions = {}): void =>
  onTarget(target, (el) => {
    if (_attached.has(el)) return;
    _attached.add(el);
    _attach(el, options);
  });
