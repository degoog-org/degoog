import { Icon } from "./icon";
import type { Child } from "../../tribute/types";

export interface StatProps {
  label: Child;
  value?: Child;
  icon?: string;
  class?: string;
}

const STAT_CLASS = "degoog-stat";

export const Stat = ({ label, value, icon, class: extra }: StatProps): JSX.Element => (
  <div class={extra ? `${STAT_CLASS} ${extra}` : STAT_CLASS}>
    {icon ? <Icon name={icon} /> : null}
    <span class="degoog-stat-label">{label}</span>
    <strong class="degoog-stat-value"><bdi>{value ?? "-"}</bdi></strong>
  </div>
);
