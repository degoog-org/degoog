import type { Child } from "../../tribute/types";
import { Button } from "../primitives/button";
import { Icon } from "../primitives/icon";

export interface PopoverProps {
  label: string;
  icon?: Child;
  class?: string;
  children?: Child;
}

const _freshId = (): string => `popover-${Math.random().toString(36).slice(2)}`;

export const Popover = ({ label, icon, class: extra, children }: PopoverProps): JSX.Element => {
  const id = _freshId();
  const name = icon ? label : undefined;
  return (
    <>
      <Button variant={icon ? "icon" : "secondary"} title={name} aria-label={name} popovertarget={id}>
        {typeof icon === "string" ? <Icon name={icon} /> : (icon ?? label)}
      </Button>
      <div class={`degoog-dropdown degoog-popover${extra ? ` ${extra}` : ""}`} id={id} popover="auto">
        {children}
      </div>
    </>
  );
};
