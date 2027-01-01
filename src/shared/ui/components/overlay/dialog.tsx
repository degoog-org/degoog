import type { Child, EventHandler } from "../../tribute/types";
import { modalClass } from "./modal";
import { ModalInside } from "./modal-inside";

export const DIALOG_TAG = "degoog-dialog";

export interface DialogProps {
  open?: boolean;
  title: Child;
  onClose: EventHandler;
  wide?: boolean;
  class?: string;
  children?: Child;
  footer?: Child;
}

export const Dialog = ({
  open = false,
  title,
  onClose,
  wide,
  class: extra,
  children,
  footer,
}: DialogProps): JSX.Element => (
  <degoog-dialog data-open={open}>
    <dialog class={modalClass(wide, extra)} onClose={onClose}>
      <ModalInside title={title} footer={footer}>
        <div>{children}</div>
      </ModalInside>
    </dialog>
  </degoog-dialog>
);
