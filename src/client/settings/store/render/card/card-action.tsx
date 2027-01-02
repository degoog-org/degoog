import { Button } from "../../../../../shared/ui/components/primitives/button";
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
  <Button
    type="button"
    variant="store"
    class={extra}
    data-tooltip={tooltip}
    data-tooltip-end=""
    aria-label={label}
    disabled={disabled}
    onClick={onClick}
  >
    <Icon name={`fa-solid ${icon}`} hidden={true} />
  </Button>
);
