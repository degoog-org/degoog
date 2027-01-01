import { splitTexts } from "../forms/field";
import { FieldText, type FieldTexts } from "../forms/field-text";
import type { EventHandler } from "../../tribute/types";

export type SwitchVariant = "row" | "field";

export interface SwitchProps extends FieldTexts {
  class?: string;
  id?: string;
  name?: string;
  value?: string;
  checked?: boolean;
  disabled?: boolean;
  onChange?: EventHandler;
  [attribute: string]: unknown;
}

const WRAP_CLASS =
  "engine-toggle degoog-toggle-wrap degoog-toggle-wrap--transparent";

export const Switch = (
  props: SwitchProps & { variant?: SwitchVariant },
): JSX.Element => {
  const { texts, control: given } = splitTexts(props);
  const { variant, ...input } = given;
  const control = (
    <>
      <input type="checkbox" {...input} />
      <span class="toggle-slider degoog-toggle"></span>
      {texts ? (
        <span class="degoog-field-text">
          <FieldText {...texts} />
        </span>
      ) : null}
    </>
  );
  if (variant === "row")
    return <span class="degoog-toggle-wrap">{control}</span>;
  if (variant === "field") return <div class={WRAP_CLASS}>{control}</div>;
  return <label class={WRAP_CLASS}>{control}</label>;
};
