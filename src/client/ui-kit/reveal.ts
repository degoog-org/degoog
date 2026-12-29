export interface RevealOptions {
  scroller?: HTMLElement | null;
  align?: "nearest" | "center";
  gap?: number;
}

const SCROLLS = /auto|scroll|hidden/;

const _scrollerOf = (item: HTMLElement): HTMLElement | null => {
  for (let up = item.parentElement; up && up !== document.body; up = up.parentElement) {
    const { overflowX, overflowY } = getComputedStyle(up);
    const tall = SCROLLS.test(overflowY) && up.scrollHeight > up.clientHeight;
    const wide = SCROLLS.test(overflowX) && up.scrollWidth > up.clientWidth;
    if (tall || wide) return up;
  }
  return null;
};

export const shiftFor = (
  item: { start: number; end: number },
  box: { start: number; end: number },
  align: "nearest" | "center",
  gap: number,
): number => {
  if (align === "center") return (item.start + item.end - box.start - box.end) / 2;
  if (item.start < box.start + gap) return item.start - box.start - gap;
  if (item.end > box.end - gap) {
    return Math.min(item.end - box.end + gap, item.start - box.start - gap);
  }
  return 0;
};

export function reveal(item: HTMLElement | null | undefined, options: RevealOptions = {}): void {
  const scroller = options.scroller ?? (item ? _scrollerOf(item) : null);
  if (!item || !scroller) return;
  const { align = "nearest", gap = 0 } = options;
  const at = item.getBoundingClientRect();
  const box = scroller.getBoundingClientRect();
  if (scroller.scrollHeight > scroller.clientHeight) {
    scroller.scrollTop += shiftFor(
      { start: at.top, end: at.bottom },
      { start: box.top, end: box.bottom },
      align,
      gap,
    );
  }
  if (scroller.scrollWidth > scroller.clientWidth) {
    scroller.scrollLeft += shiftFor(
      { start: at.left, end: at.right },
      { start: box.left, end: box.right },
      align,
      gap,
    );
  }
}
