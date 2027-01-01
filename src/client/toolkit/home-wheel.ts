const HOME = "#main-home";
const ROW = ".degoog-strip";

export const scrollSideways = (event: WheelEvent): void => {
  const row =
    event.target instanceof Element ? event.target.closest(ROW) : null;
  if (!row || event.ctrlKey || event.deltaX) return;
  const before = row.scrollLeft;
  row.scrollLeft +=
    getComputedStyle(row).direction === "rtl" ? -event.deltaY : event.deltaY;
  if (row.scrollLeft !== before) event.preventDefault();
};

export function startHomeWheel(): void {
  document
    .querySelector<HTMLElement>(HOME)
    ?.addEventListener("wheel", scrollSideways, { passive: false });
}
