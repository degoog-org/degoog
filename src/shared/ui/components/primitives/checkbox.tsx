import { splitTexts } from "../forms/field";
import { FieldText, type FieldTexts } from "../forms/field-text";
import { Icon } from "./icon";
import type { Child, EventHandler } from "../../tribute/types";

export type CheckboxVariant = "row";

export interface CheckboxProps extends FieldTexts {
  class?: string;
  id?: string;
  name?: string;
  value?: string;
  checked?: boolean;
  disabled?: boolean;
  onChange?: EventHandler;
  children?: Child;
  [attribute: string]: unknown;
}

export const Checkbox = (
  props: CheckboxProps & { variant?: CheckboxVariant },
): JSX.Element => {
  const { texts, control: given } = splitTexts(props);
  const { variant, children, ...input } = given;
  const control = (
    <>
      <input type="checkbox" {...input} />
      <span class="degoog-checkbox">
        <Icon name="fa-solid fa-check" />
      </span>
      {texts ? (
        <span class="degoog-field-text">
          <FieldText {...texts} />
        </span>
      ) : null}
      {children}
    </>
  );
  return variant === "row" ? (
    control
  ) : (
    <label class="degoog-checkbox-wrap">{control}</label>
  );
};
