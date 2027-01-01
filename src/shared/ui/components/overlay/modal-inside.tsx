import { RawDogIt } from "../../tribute/rawdogit";
import type { Child } from "../../tribute/types";
import { Button } from "../primitives/button";

export interface ModalInsideProps {
  id?: string;
  title?: Child;
  bodyClass?: string;
  children?: Child;
  footer?: Child;
}

export const ModalInside = ({
  id,
  title,
  bodyClass,
  children,
  footer,
}: ModalInsideProps): JSX.Element => {
  const idOf = (part: string): string | undefined => id && `${id}-${part}`;
  return (
    <>
      <div class="ext-modal-header">
        <h2 class="ext-modal-title" id={idOf("title")}>
          {title ?? ""}
        </h2>
        <Button variant="close" id={idOf("close")} type="button">
          <RawDogIt html={"&times;"} />
        </Button>
      </div>
      <div
        class={bodyClass ? `ext-modal-body ${bodyClass}` : "ext-modal-body"}
        id={idOf("body")}
      >
        {children}
      </div>
      {footer === undefined ? null : (
        <div class="ext-modal-footer">{footer}</div>
      )}
    </>
  );
};
