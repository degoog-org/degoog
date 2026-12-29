import { onTarget, type Target } from "./targets";

const PACKED_ATTR = "data-packed";
const _loose = new WeakSet<Element>();
const _packed = new WeakSet<Element>();

export const rowSpan = (height: number, gap: number, row: number): number =>
  Math.max(1, Math.ceil((height + gap) / row));

export const fixedRow = (rows: string): number => {
  const size = parseFloat(rows);
  return /^[\d.]+px$/.test(rows) && size > 0 ? size : 0;
};

const _sizes = (): ResizeObserver =>
  new ResizeObserver((entries, observer) => {
    for (const { target } of entries) {
      if (target.isConnected) _place(target as HTMLElement, observer);
    }
  });

let _observer: ResizeObserver | null = null;

function _release(grid: HTMLElement, observer: ResizeObserver): void {
  _loose.add(grid);
  grid.removeAttribute(PACKED_ATTR);
  for (const item of grid.children) {
    observer.unobserve(item);
    (item as HTMLElement).style.removeProperty("grid-row-end");
  }
}

function _place(item: HTMLElement, observer: ResizeObserver): void {
  const grid = item.parentElement;
  if (!grid?.hasAttribute(PACKED_ATTR) || _loose.has(grid)) return;
  const look = getComputedStyle(grid);
  const row = fixedRow(look.gridAutoRows);
  if (!row) {
    item.style.removeProperty("grid-row-end");
    return;
  }
  const { width, height } = item.getBoundingClientRect();
  if (!height) return;
  const pitch = row + (parseFloat(look.rowGap) || 0);
  item.style.gridRowEnd = `span ${rowSpan(height, parseFloat(look.columnGap) || 0, pitch)}`;
  const after = item.getBoundingClientRect();
  if (after.width === width && Math.abs(after.height - height) > 1) _release(grid, observer);
}

export const packGrid = (target: Target): void =>
  onTarget(target, (grid) => {
    if (_packed.has(grid)) return;
    _packed.add(grid);
    const observer = (_observer ??= _sizes());
    grid.setAttribute(PACKED_ATTR, "");
    const follow = (): void => {
      if (_loose.has(grid)) return;
      for (const item of grid.children) observer.observe(item);
    };
    new MutationObserver(follow).observe(grid, { childList: true });
    follow();
  });
