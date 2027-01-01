import { Field, splitTexts } from "../forms/field";
import type { FieldTexts } from "../forms/field-text";
import { attributesWithClass } from "./attributes";
import { FIELD_LOOKS, fieldClass, type FieldVariant } from "./field-look";
import { Icon } from "./icon";
import type { EventHandler } from "../../tribute/types";

export interface InputProps extends FieldTexts {
  type?: string;
  id?: string;
  class?: string;
  value?: string | number;
  placeholder?: string;
  disabled?: boolean;
  min?: number | string;
  max?: number | string;
  step?: number | string;
  unit?: string;
  icon?: string;
  onInput?: EventHandler;
  onChange?: EventHandler;
  onKeyDown?: EventHandler;
  [attribute: string]: unknown;
}

const _NumberInput = ({
  id,
  class: extra,
  "data-save-key": saveKey,
  min,
  max,
  step = 1,
  placeholder,
  unit,
  ...rest
}: InputProps): JSX.Element => (
  <span class="settings-num">
    <input
      type="number"
      inputmode="numeric"
      id={id}
      class={fieldClass("settings", extra ? `settings-num-input ${extra}` : "settings-num-input")}
      data-save-key={saveKey as string | undefined}
      min={min}
      max={max}
      step={step}
      placeholder={placeholder}
      {...rest}
    />
    {unit ? <span class="settings-unit">{unit}</span> : null}
  </span>
);

const _Control = (props: InputProps & { variant?: FieldVariant }): JSX.Element => {
  const { variant, ...field } = props;
  if (field.type === "number" && variant !== "dialog") return <_NumberInput {...field} />;
  return <input {...attributesWithClass(props, fieldClass(variant, field.class), FIELD_LOOKS)} />;
};

export const Input = (props: InputProps & { variant?: FieldVariant }): JSX.Element => {
  const { texts, control } = splitTexts(props);
  const { icon, ...field } = control;
  const input = icon ? (
    <span class="settings-filter">
      <Icon name={icon} hidden={true} />
      <_Control {...field} />
    </span>
  ) : (
    <_Control {...field} />
  );
  return texts ? <Field texts={texts}>{input}</Field> : input;
};
