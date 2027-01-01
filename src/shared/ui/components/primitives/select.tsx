import { attributesWithClass } from "./attributes";
import { FIELD_LOOKS, fieldClass, type FieldVariant } from "./field-look";
import type { Child, EventHandler } from "../../tribute/types";

export type SelectVariant = FieldVariant | "filter" | "block";

export interface SelectProps {
  id?: string;
  class?: string;
  wrapClass?: string;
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
  if (variant === "filter") return extra ? `degoog-select ${extra}` : "degoog-select";
  if (variant === "dialog") return fieldClass(variant, extra ? `${extra} ext-field-select` : "ext-field-select");
  return fieldClass("settings", extra);
};

export const Select = ({
  wrapClass,
  ...props
}: SelectProps & { variant?: SelectVariant }): JSX.Element => {
  const variant = props.variant ?? "settings";
  const wrap = wrapClass ? `${WRAP_CLASSES[variant]} ${wrapClass}` : WRAP_CLASSES[variant];
  const select = (
    <select {...attributesWithClass(props, _selectClass(variant, props.class), FIELD_LOOKS)}>
      {props.children}
    </select>
  );
  return variant === "dialog" || variant === "block" ? (
    <div class={wrap}>{select}</div>
  ) : (
    <span class={wrap}>{select}</span>
  );
};
