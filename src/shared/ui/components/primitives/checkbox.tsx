import { Icon } from "./icon";
import type { Child, EventHandler } from "../../tribute/types";

export type CheckboxVariant = "row";

export interface CheckboxProps {
  class?: string;
  id?: string;
  value?: string;
  checked?: boolean;
  disabled?: boolean;
  onChange?: EventHandler;
  children?: Child;
  [attribute: string]: unknown;
}

export const Checkbox = ({
  variant,
  children,
  ...input
}: CheckboxProps & { variant?: CheckboxVariant }): JSX.Element => {
  const control = (
    <>
      <input type="checkbox" {...input} />
      <span class="degoog-checkbox">
        <Icon name="fa-solid fa-check" />
      </span>
      {children}
    </>
  );
  return variant === "row" ? control : <label class="degoog-checkbox-wrap">{control}</label>;
};
