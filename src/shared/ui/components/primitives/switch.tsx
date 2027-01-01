import type { EventHandler } from "../../tribute/types";

export type SwitchVariant = "row" | "field";

export interface SwitchProps {
  class?: string;
  id?: string;
  checked?: boolean;
  disabled?: boolean;
  onChange?: EventHandler;
  [attribute: string]: unknown;
}

const WRAP_CLASS = "engine-toggle degoog-toggle-wrap degoog-toggle-wrap--transparent";

export const Switch = ({
  variant,
  ...input
}: SwitchProps & { variant?: SwitchVariant }): JSX.Element => {
  const control = (
    <>
      <input type="checkbox" {...input} />
      <span class="toggle-slider degoog-toggle"></span>
    </>
  );
  if (variant === "row") return <span class="degoog-toggle-wrap">{control}</span>;
  if (variant === "field") return <div class={WRAP_CLASS}>{control}</div>;
  return <label class={WRAP_CLASS}>{control}</label>;
};
