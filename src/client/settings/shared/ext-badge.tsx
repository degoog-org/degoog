import { badgeClass } from "../../../shared/ui/components/primitives/badge";
import { Icon } from "../../../shared/ui/components/primitives/icon";

const t = window.scopedT("core");

const WARNING = "fa-solid fa-triangle-exclamation";

const VARIANTS = {
  "proxy-exposed": { key: "exposure-exposed", icon: WARNING },
  "proxy-safe": { key: "exposure-safe", icon: "fa-solid fa-circle-check" },
  "proxy-unknown": { key: "exposure-unknown", icon: "fa-solid fa-circle-info" },
  "restart-required": { key: "restart-required", icon: WARNING },
  /** @deprecated old extension system */
  "old-system": {
    key: "old-extension-system",
    icon: "fa-solid fa-hourglass-half",
  },
} as const;

export type ExtBadgeVariant = keyof typeof VARIANTS;

export const ExtBadge = ({
  variant,
}: {
  variant: ExtBadgeVariant;
}): JSX.Element => {
  const { key, icon } = VARIANTS[variant];
  const text = t(`settings-page.extensions.${key}`);
  return (
    <span
      class={badgeClass(variant)}
      data-tooltip={text}
      role="img"
      aria-label={text}
      tabindex="0"
    >
      <Icon name={icon} hidden={true} />
    </span>
  );
};
