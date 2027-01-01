import type { Child } from "../../tribute/types";
import { Button } from "../primitives/button";
import { Icon } from "../primitives/icon";

export interface PopoverProps {
  label: string;
  icon?: Child;
  id?: string;
  class?: string;
  children?: Child;
}

interface Owner {
  routeUrl: (path: string) => string;
}

const SPACES = /\s+/g;

export const Popover = (
  { label, icon, id, class: extra, children }: PopoverProps,
  { routeUrl }: Owner,
): JSX.Element => {
  const target = id ?? routeUrl(label).replace(SPACES, "-");
  const name = icon ? label : undefined;
  return (
    <>
      <Button variant={icon ? "icon" : "secondary"} title={name} aria-label={name} popovertarget={target}>
        {typeof icon === "string" ? <Icon name={icon} /> : (icon ?? label)}
      </Button>
      <div class={`degoog-dropdown degoog-popover${extra ? ` ${extra}` : ""}`} id={target} popover="auto">
        {children}
      </div>
    </>
  );
};
