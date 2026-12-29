export interface VisibleArea {
  top: number;
  bottom: number;
}

export const visibleArea = (): VisibleArea => {
  const view = window.visualViewport;
  const top = view?.offsetTop ?? 0;
  return { top, bottom: top + (view?.height ?? window.innerHeight) };
};

let _tracking = false;

export function trackKeyboard(): void {
  const view = window.visualViewport;
  if (_tracking || !view) return;
  _tracking = true;
  const measure = (): void => {
    const root = document.documentElement.style;
    const height = view.height * view.scale;
    const covered = Math.max(0, window.innerHeight - height - view.offsetTop);
    root.setProperty("--keyboard-height", `${covered}px`);
    root.setProperty("--visible-height", `${height}px`);
  };
  view.addEventListener("resize", measure);
  view.addEventListener("scroll", measure);
  measure();
}
