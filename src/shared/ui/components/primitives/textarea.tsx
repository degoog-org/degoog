import { attributesWithClass } from "./attributes";
import { FIELD_LOOKS, fieldClass, type FieldVariant } from "./field-look";
import type { Child, EventHandler } from "../../tribute/types";

export interface TextareaProps {
  id?: string;
  class?: string;
  mono?: boolean;
  rows?: number;
  placeholder?: string;
  disabled?: boolean;
  onInput?: EventHandler;
  onChange?: EventHandler;
  children?: Child;
  [attribute: string]: unknown;
}

const _textareaClass = (variant: FieldVariant, mono?: boolean, extra?: string): string => {
  if (variant === "dialog") return fieldClass(variant, extra);
  const own = ["settings-textarea", mono ? "settings-textarea--mono" : "", extra ?? ""];
  return fieldClass(variant, own.filter(Boolean).join(" "));
};

export const Textarea = (props: TextareaProps & { variant?: FieldVariant }): JSX.Element => (
  <textarea
    {...attributesWithClass(props, _textareaClass(props.variant ?? "settings", props.mono, props.class), [
      ...FIELD_LOOKS,
      "mono",
    ])}
  >
    {props.children}
  </textarea>
);
