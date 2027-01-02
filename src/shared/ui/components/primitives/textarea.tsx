import { Field, splitTexts } from "../forms/field";
import type { FieldTexts } from "../forms/field-text";
import { attributesWithClass } from "./attributes";
import { FIELD_LOOKS, fieldClass, type FieldVariant } from "./field-look";
import type { Child, EventHandler } from "../../tribute/types";

export interface TextareaProps extends FieldTexts {
  id?: string;
  class?: string;
  mono?: boolean;
  rows?: number;
  value?: string | number;
  placeholder?: string;
  disabled?: boolean;
  onInput?: EventHandler;
  onChange?: EventHandler;
  children?: Child;
  [attribute: string]: unknown;
}

const _textareaClass = (
  variant: FieldVariant,
  mono?: boolean,
  extra?: string,
): string => {
  if (variant === "dialog") return fieldClass(variant, extra);
  const own = [
    "settings-textarea",
    mono ? "settings-textarea--mono" : "",
    extra ?? "",
  ];
  return fieldClass(variant, own.filter(Boolean).join(" "));
};

export const Textarea = (
  props: TextareaProps & { variant?: FieldVariant },
): JSX.Element => {
  const { texts, control } = splitTexts(props);
  const { variant = "settings", mono, class: extra, children } = control;
  const textarea = (
    <textarea
      {...attributesWithClass(control, _textareaClass(variant, mono, extra), [
        ...FIELD_LOOKS,
        "mono",
      ])}
    >
      {children}
    </textarea>
  );
  return texts ? <Field texts={texts}>{textarea}</Field> : textarea;
};
