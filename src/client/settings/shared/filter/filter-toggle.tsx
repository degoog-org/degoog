import { Icon } from "../../../../shared/ui/components/primitives/icon";

export const FilterToggle = ({
  label,
  active,
  open,
  controls,
  onToggle,
}: {
  label: string;
  active: number;
  open: boolean;
  controls: string;
  onToggle: () => void;
}): JSX.Element => (
  <button
    type="button"
    class={active ? "filter-toggle filter-toggle--set" : "filter-toggle"}
    aria-expanded={String(open)}
    aria-controls={controls}
    onClick={onToggle}
  >
    <Icon name="fa-solid fa-sliders" hidden={true} />
    <span>{label}</span>
    {active ? <span class="filter-toggle-n">{String(active)}</span> : null}
  </button>
);
