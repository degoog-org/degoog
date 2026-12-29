import { FaIcon } from "../fa-icon";
import type { Child } from "../../../../../shared/ui/tribute/types";

export const AttentionLabel = ({
  icon,
  danger = false,
  text,
  children,
}: {
  icon: string;
  danger?: boolean;
  text: string;
  children?: Child;
}): JSX.Element => (
  <span class="settings-row-label store-att-label">
    <FaIcon
      name={icon}
      class={danger ? "store-att-icon store-att-icon--danger" : "store-att-icon"}
    />
    {children}
    {text}
  </span>
);
