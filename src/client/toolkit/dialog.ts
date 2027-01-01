import { DIALOG_TAG } from "../../shared/ui/components/overlay/dialog";
import { onBackdropClick } from "../../shared/ui/components/overlay/shell";

const OPEN = "data-open";
const CLOSE_BUTTON = ".ext-modal-close";
const TITLE = ".ext-modal-title";

class DialogElement extends HTMLElement {
  static observedAttributes = [OPEN];

  private _ready?: HTMLDialogElement;

  connectedCallback(): void {
    this._followSoon();
  }

  disconnectedCallback(): void {
    this._ready?.removeAttribute("open");
  }

  attributeChangedCallback(): void {
    this._followSoon();
  }

  private _followSoon(): void {
    queueMicrotask(() => {
      const dialog = this.firstElementChild;
      if (this.isConnected && dialog instanceof HTMLDialogElement)
        this._follow(dialog);
    });
  }

  private _follow(dialog: HTMLDialogElement): void {
    if (this._ready !== dialog) this._prepare(dialog);
    const shouldBeOpen = this.hasAttribute(OPEN);
    if (shouldBeOpen === dialog.open) return;
    if (!shouldBeOpen) return dialog.close();
    dialog.ariaLabel = dialog.querySelector(TITLE)?.textContent ?? null;
    dialog.showModal();
  }

  private _prepare(dialog: HTMLDialogElement): void {
    this._ready = dialog;
    const close = dialog.querySelector<HTMLButtonElement>(CLOSE_BUTTON);
    if (close)
      close.ariaLabel = window.scopedT("core")(
        "settings-page.modal.close-aria",
      );
    close?.addEventListener("click", () => dialog.close());
    onBackdropClick(dialog, () => dialog.close());
  }
}

customElements.define(DIALOG_TAG, DialogElement);
