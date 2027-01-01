import { Icon } from "../../../../../shared/ui/components/primitives/icon";

export const CardAction = ({
  icon,
  tooltip,
  label,
  class: extra,
  disabled,
  onClick,
}: {
  icon: string;
  tooltip: string;
  label: string;
  class: string;
  disabled: boolean;
  onClick: () => void;
}): JSX.Element => (
  <button
    type="button"
    class={`store-icon-btn ${extra}`}
    data-tooltip={tooltip}
    data-tooltip-end=""
    aria-label={label}
    disabled={disabled}
    onClick={onClick}
  >
    <Icon name={`fa-solid ${icon}`} hidden={true} />
  </button>
);
