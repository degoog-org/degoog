import { Field, splitTexts } from "../forms/field";
import type { FieldTexts } from "../forms/field-text";
import { attributesWithClass } from "./attributes";
import { FIELD_LOOKS, fieldClass, type FieldVariant } from "./field-look";
import { CLEAR_ATTR } from "./field-attributes";
import { Icon } from "./icon";
import { RangeInput } from "./range-input";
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
      class={fieldClass(
        "settings",
        extra ? `settings-num-input ${extra}` : "settings-num-input",
      )}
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

const _Control = (
  props: InputProps & { variant?: FieldVariant },
): JSX.Element => {
  const { variant, ...field } = props;
  if (field.type === "number" && variant !== "dialog")
    return <_NumberInput {...field} />;
  const shown = field.type === "file" ? { ...props, value: undefined } : props;
  return (
    <input
      {...attributesWithClass(
        shown,
        fieldClass(variant, field.class),
        FIELD_LOOKS,
      )}
    />
  );
};

const _ClearButton = (): JSX.Element => (
  <button
    type="button"
    class="degoog-search-clear"
    tabindex="-1"
    aria-hidden="true"
    {...{ [CLEAR_ATTR]: true }}
  >
    <Icon name="xmark" hidden={true} />
  </button>
);

const _dressed = ({
  icon,
  ...field
}: InputProps & { variant?: FieldVariant }): JSX.Element => {
  const isSearch = field.type === "search" && !field.variant;
  const shownIcon = icon ?? (isSearch ? "magnifying-glass" : undefined);
  if (!shownIcon) return <_Control {...field} />;
  return (
    <span class="settings-filter">
      <Icon name={shownIcon} hidden={true} />
      <_Control {...(isSearch ? { placeholder: " ", ...field } : field)} />
      {isSearch ? <_ClearButton /> : null}
    </span>
  );
};

export const Input = (
  props: InputProps & { variant?: FieldVariant },
): JSX.Element => {
  const { texts, control } = splitTexts(props);
  if (control.type === "range")
    return <RangeInput texts={texts} {...control} />;
  const input = _dressed(control);
  return texts ? <Field texts={texts}>{input}</Field> : input;
};
