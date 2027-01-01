export const ALL_ICON = "fa-layer-group";

const TAB_SCROLL_GAP = 8;

export const revealActiveTab = (id: string): void => {
  const bar = document.getElementById(id);
  const active = bar?.querySelector<HTMLElement>('[aria-selected="true"]');
  if (!bar || !active) return;
  const left = active.offsetLeft;
  if (
    left < bar.scrollLeft ||
    left + active.offsetWidth > bar.scrollLeft + bar.clientWidth
  )
    bar.scrollLeft = left - TAB_SCROLL_GAP;
};

export const focusTab = (id: string, value: string): void => {
  document
    .getElementById(id)
    ?.querySelector<HTMLElement>(`[data-value="${CSS.escape(value)}"]`)
    ?.focus();
};
