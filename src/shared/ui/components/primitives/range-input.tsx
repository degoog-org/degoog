import { Field } from "../forms/field";
import type { FieldTexts } from "../forms/field-text";
import {
  FILLED,
  filledPart,
  NUMBER_ATTR,
  RANGE_ATTR,
} from "./field-attributes";
import type { InputProps } from "./input";

const RANGE_CLASS = "degoog-range";

export const RangeInput = ({
  texts,
  class: extra,
  type: _type,
  icon: _icon,
  min = 0,
  max = 100,
  step = 1,
  value = min,
  unit,
  ...rest
}: InputProps & { texts: FieldTexts | null }): JSX.Element => {
  const head = (
    <span class="degoog-range-text">
      <span>{texts?.label}</span>
      <span aria-hidden="true">
        <span {...{ [NUMBER_ATTR]: true }}>{value}</span>
        {unit ? ` ${unit}` : null}
      </span>
    </span>
  );
  return (
    <Field texts={{ ...texts, label: head }}>
      <input
        class={extra ? `${RANGE_CLASS} ${extra}` : RANGE_CLASS}
        type="range"
        min={min}
        max={max}
        step={step}
        value={value}
        style={`${FILLED}: ${filledPart(value, min, max)}`}
        {...{ [RANGE_ATTR]: true }}
        {...rest}
      />
    </Field>
  );
};
