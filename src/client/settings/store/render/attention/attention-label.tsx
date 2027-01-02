import { Icon } from "../../../../../shared/ui/components/primitives/icon";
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
    <Icon
      name={`fa-solid ${icon} store-att-icon${danger ? " store-att-icon--danger" : ""}`}
      hidden={true}
    />
    {children}
    {text}
  </span>
);
