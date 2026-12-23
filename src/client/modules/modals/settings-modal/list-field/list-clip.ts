import {
  FIRST_CLIPPED_ROW,
  isListClippable,
  isRowClipped,
} from "./list-field-data";

const t = window.scopedT("core");

export interface ListClip {
  open: () => void;
  refresh: () => void;
}

export const initListClip = (
  rowsEl: HTMLElement,
  link: HTMLButtonElement,
): ListClip => {
  let expanded = false;
  const rows = (): HTMLElement[] =>
    Array.from(rowsEl.querySelectorAll<HTMLElement>(".ext-list-row"));

  const refresh = (): void => {
    const all = rows();
    all.forEach((rowEl, at) => {
      rowEl.hidden = isRowClipped(at, all.length, expanded);
    });
    link.hidden = !isListClippable(all.length);
    link.setAttribute("aria-expanded", String(expanded));
    link.textContent = expanded
      ? t("settings-page.store.show-less")
      : t("settings-page.server.show-all", { count: String(all.length) });
  };

  function open(): void {
    if (expanded) return;
    expanded = true;
    refresh();
  }

  const openFromHandle = (event: Event): void => {
    const target = event.target as HTMLElement;
    if (target.closest("[data-drag-handle]")) open();
  };

  link.addEventListener("click", () => {
    expanded = !expanded;
    refresh();
    if (expanded) {
      rows()
        [FIRST_CLIPPED_ROW]?.querySelector<HTMLElement>("[data-drag-handle]")
        ?.focus({ preventScroll: true });
      return;
    }
    link.focus();
    link.scrollIntoView({ block: "nearest" });
  });

  rowsEl.addEventListener("pointerdown", openFromHandle, true);
  rowsEl.addEventListener(
    "keydown",
    (event) => {
      if (event.key === "ArrowUp" || event.key === "ArrowDown") {
        openFromHandle(event);
      }
    },
    true,
  );

  refresh();

  return { open, refresh };
};
