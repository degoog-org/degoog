const POINT = ".degoog-chart li[tabindex]";
const STEPS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

const _pick = (points: HTMLElement[], picked: HTMLElement): void => {
  for (const point of points) point.tabIndex = point === picked ? 0 : -1;
  picked.focus();
};

export function stepPoint(event: KeyboardEvent): void {
  if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
  const point =
    event.target instanceof Element
      ? event.target.closest<HTMLElement>(POINT)
      : null;
  if (!point?.parentElement) return;
  const points = [...point.parentElement.children].filter((each) =>
    each.matches(POINT),
  ) as HTMLElement[];
  const at = points.indexOf(point);
  const ends: Record<string, number> = { Home: 0, End: points.length - 1 };
  const next =
    points[event.key in STEPS ? at + STEPS[event.key] : ends[event.key]];
  if (!next) return;
  event.preventDefault();
  _pick(points, next);
}

export function initChartKeys(): void {
  document.addEventListener("keydown", stepPoint);
}
