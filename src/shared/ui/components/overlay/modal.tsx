import type { Child } from "../../tribute/types";
import { ModalInside } from "./modal-inside";

export interface ModalProps {
  /** Id prefix. Yields `<id>-overlay`, `<id>`, `<id>-title`, `<id>-body`, `<id>-close`. */
  id: string;
  title?: string;
  wide?: boolean;
  modalClass?: string;
  bodyClass?: string;
  children?: Child;
  footer?: Child;
}

export const modalClass = (wide?: boolean, extra?: string): string => {
  const parts = ["ext-modal"];
  if (wide) parts.push("ext-modal--wide");
  if (extra) parts.push(extra);
  return parts.join(" ");
};

export const Modal = ({
  id,
  title,
  wide,
  modalClass: extra,
  bodyClass,
  children,
  footer,
}: ModalProps): JSX.Element => (
  <div class="ext-modal-overlay" id={`${id}-overlay`} style="display: none">
    <div
      class={modalClass(wide, extra)}
      id={id}
      role="dialog"
      aria-modal="true"
      aria-labelledby={`${id}-title`}
    >
      <ModalInside id={id} title={title} bodyClass={bodyClass} footer={footer}>
        {children}
      </ModalInside>
    </div>
  </div>
);
