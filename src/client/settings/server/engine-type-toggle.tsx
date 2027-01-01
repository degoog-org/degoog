import { Checkbox } from "../../../shared/ui/components/primitives/checkbox";

export const EngineTypeToggle = ({
  type,
  checked,
  onChange,
}: {
  type: string;
  checked: boolean;
  onChange: () => void;
}): JSX.Element => (
  <label class="degoog-checkbox-wrap settings-type-check" data-type={type}>
    <Checkbox
      variant="row"
      class="settings-toggle"
      value={type}
      checked={checked}
      onChange={onChange}
    />
    <span class="settings-type-name">{type}</span>
  </label>
);
