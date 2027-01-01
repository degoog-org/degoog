import { Field, splitTexts } from "../forms/field";
import type { FieldTexts } from "../forms/field-text";
import { attributesWithClass } from "./attributes";
import { FIELD_LOOKS, fieldClass, type FieldVariant } from "./field-look";
import type { Child, EventHandler } from "../../tribute/types";

export type SelectVariant = FieldVariant | "filter" | "block";

export interface SelectProps extends FieldTexts {
  id?: string;
  class?: string;
  wrapClass?: string;
  value?: string | number;
  disabled?: boolean;
  onChange?: EventHandler;
  children?: Child;
  [attribute: string]: unknown;
}

const WRAP_CLASSES: Record<SelectVariant, string> = {
  settings: "degoog-select-wrap settings-select-wrap",
  dialog: "ext-field-select-wrap degoog-select-wrap",
  filter: "degoog-select-wrap filter-select",
  block: "degoog-select-wrap",
};

const _selectClass = (variant: SelectVariant, extra?: string): string => {
  if (variant === "filter")
    return extra ? `degoog-select ${extra}` : "degoog-select";
  if (variant === "dialog")
    return fieldClass(
      variant,
      extra ? `${extra} ext-field-select` : "ext-field-select",
    );
  return fieldClass("settings", extra);
};

export const Select = (
  props: SelectProps & { variant?: SelectVariant },
): JSX.Element => {
  const { texts, control } = splitTexts(props);
  const { wrapClass, ...field } = control;
  const variant = field.variant ?? "settings";
  const wrap = wrapClass
    ? `${WRAP_CLASSES[variant]} ${wrapClass}`
    : WRAP_CLASSES[variant];
  const select = (
    <select
      {...attributesWithClass(
        field,
        _selectClass(variant, field.class),
        FIELD_LOOKS,
      )}
    >
      {field.children}
    </select>
  );
  const box =
    variant === "dialog" || variant === "block" ? (
      <div class={wrap}>{select}</div>
    ) : (
      <span class={wrap}>{select}</span>
    );
  return texts ? <Field texts={texts}>{box}</Field> : box;
};
