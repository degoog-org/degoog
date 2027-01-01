import { COPY_ATTR } from "../../../shared/ui/components/primitives/copy-attribute";
import { copyTextToClipboard } from "./clipboard";

const DONE_ATTR = "data-degoog-copied";
const SHOWN_MS = 1500;

const t = window.scopedT("core");
const _timers = new WeakMap<Element, ReturnType<typeof setTimeout>>();
let _spoken: HTMLElement | null = null;

const _speaker = (): HTMLElement => {
  const speaker = document.createElement("div");
  speaker.className = "degoog-spoken";
  speaker.setAttribute("role", "status");
  document.body.append(speaker);
  return speaker;
};

function _show(button: Element, ok: boolean): void {
  clearTimeout(_timers.get(button));
  button.setAttribute(DONE_ATTR, ok ? "yes" : "no");
  if (ok && _spoken)
    _spoken.textContent = t("settings-page.server.api-key-copied");
  _timers.set(
    button,
    setTimeout(() => {
      button.removeAttribute(DONE_ATTR);
      if (_spoken) _spoken.textContent = "";
    }, SHOWN_MS),
  );
}

export async function copyFrom({ target }: Event): Promise<void> {
  const button =
    target instanceof Element ? target.closest(`[${COPY_ATTR}]`) : null;
  if (!button) return;
  _spoken ??= _speaker();
  const text = button.getAttribute(COPY_ATTR) ?? "";
  _show(
    button,
    await copyTextToClipboard(text, button.closest("dialog") ?? document.body),
  );
}

export function initCopyButtons(): void {
  document.addEventListener("click", (event) => void copyFrom(event), {
    capture: true,
  });
}
