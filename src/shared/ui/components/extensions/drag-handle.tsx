import { Icon } from "../primitives/icon";

export const DragHandle = ({ label }: { label: string }): JSX.Element => (
  <span
    class="degoog-drag-handle"
    data-drag-handle={true}
    tabindex="0"
    role="button"
    title={label}
    aria-label={label}
  >
    <Icon name="fa-solid fa-grip-vertical" />
  </span>
);
