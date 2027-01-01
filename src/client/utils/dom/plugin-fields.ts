import {
  CLEAR_ATTR,
  FILLED,
  filledPart,
  NUMBER_ATTR,
  RANGE_ATTR,
} from "../../../shared/ui/components/primitives/field-attributes";

const _from = ({ target }: Event, selector: string): Element | null =>
  target instanceof Element ? target.closest(selector) : null;

export function showNumber(event: Event): void {
  const range = _from(event, `[${RANGE_ATTR}]`) as HTMLInputElement | null;
  if (!range) return;
  range.style.setProperty(
    FILLED,
    String(filledPart(range.value, range.min, range.max)),
  );
  const number = range
    .closest("label")
    ?.querySelector(`[${NUMBER_ATTR}]`)?.firstChild;
  if (number) number.nodeValue = range.value;
}

export function emptySearch(event: Event): void {
  const input = _from(event, `[${CLEAR_ATTR}]`)?.parentElement?.querySelector(
    "input",
  );
  if (!input) return;
  input.value = "";
  for (const name of ["input", "change"])
    input.dispatchEvent(new Event(name, { bubbles: true }));
  input.focus();
}

export function initPluginFields(): void {
  document.addEventListener("input", showNumber);
  document.addEventListener("click", emptySearch);
}
