function _fallbackCopy(text: string, place: HTMLElement): boolean {
  const focused = document.activeElement;
  const el = document.createElement("textarea");
  el.value = text;
  el.setAttribute("readonly", "");
  el.style.position = "fixed";
  el.style.left = "-9999px";
  place.appendChild(el);
  el.select();
  try {
    return document.execCommand("copy");
  } finally {
    el.remove();
    if (focused instanceof HTMLElement) focused.focus({ preventScroll: true });
  }
}

export async function copyTextToClipboard(
  text: string,
  place: HTMLElement = document.body,
): Promise<boolean> {
  if (navigator.clipboard && window.isSecureContext) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      return _fallbackCopy(text, place);
    }
  }
  return _fallbackCopy(text, place);
}
