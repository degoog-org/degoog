export type PressRole = "button" | "link";

export const PRESS_ATTR = "data-press";
const PRESS_KEYS = new Set(["Enter", " "]);

export function makePressable(el: HTMLElement, role: PressRole, label = ""): void {
  el.setAttribute(PRESS_ATTR, "");
  if (!el.hasAttribute("tabindex")) el.setAttribute("tabindex", "0");
  if (!el.hasAttribute("role")) el.setAttribute("role", role);
  if (label && !el.hasAttribute("aria-label")) el.setAttribute("aria-label", label);
}

export function pressFromKey(event: KeyboardEvent): void {
  if (event.defaultPrevented || !PRESS_KEYS.has(event.key)) return;
  if (event.altKey || event.ctrlKey || event.metaKey) return;
  const target = event.target as HTMLElement | null;
  if (!target?.hasAttribute?.(PRESS_ATTR)) return;
  event.preventDefault();
  if (!event.repeat) target.click();
}

export function initPressKeys(): void {
  document.addEventListener("keydown", pressFromKey);
}
