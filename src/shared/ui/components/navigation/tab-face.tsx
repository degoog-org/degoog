import { Icon } from "../primitives/icon";
import type { Child } from "../../tribute/types";

export interface PageTab {
  label: Child;
  value?: string;
  icon?: string;
  count?: number;
  content?: Child;
  href?: string;
}

export interface PageTabsProps {
  label: string;
  tabs: PageTab[];
  value?: string;
}

export const tabClass = (isOpen: boolean): string => (isOpen ? "degoog-tab active" : "degoog-tab");

export const TabFace = ({ icon, label, count }: PageTab): JSX.Element => (
  <>
    {icon ? <Icon name={icon} /> : null}
    {label}
    {count === undefined ? null : <small>{count}</small>}
  </>
);
