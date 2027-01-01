const TAB = '.degoog-tabs > [role="tab"]';
const STEPS: Record<string, number> = { ArrowRight: 1, ArrowLeft: -1 };

const _tabOf = ({ target }: Event): HTMLElement | null =>
  target instanceof Element ? target.closest<HTMLElement>(TAB) : null;

const _together = (tab: HTMLElement): HTMLElement[] =>
  [...(tab.parentElement?.children ?? [])] as HTMLElement[];

function _open(picked: HTMLElement): void {
  for (const tab of _together(picked)) {
    const isOpen = tab === picked;
    tab.classList.toggle("active", isOpen);
    tab.setAttribute("aria-selected", String(isOpen));
    tab.tabIndex = isOpen ? 0 : -1;
    const panel = document.getElementById(
      tab.getAttribute("aria-controls") ?? "",
    );
    if (panel) panel.hidden = !isOpen;
  }
}

export function pickTab(event: Event): void {
  const tab = _tabOf(event);
  if (tab) _open(tab);
}

export function stepTab(event: KeyboardEvent): void {
  const step = STEPS[event.key];
  const tab = _tabOf(event);
  if (!step || !tab || event.altKey || event.ctrlKey || event.metaKey) return;
  event.preventDefault();
  const tabs = _together(tab);
  const towards = getComputedStyle(tab).direction === "rtl" ? -step : step;
  const next = tabs[(tabs.indexOf(tab) + towards + tabs.length) % tabs.length];
  _open(next);
  next.focus();
}

export function initSwitchTabs(): void {
  document.addEventListener("click", pickTab);
  document.addEventListener("keydown", stepTab);
}
