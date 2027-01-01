import { Select } from "../../../../../shared/ui/components/primitives/select";
import { SubLabel } from "./list-sub-label";
import type { SettingField } from "../../../../../shared/settings/setting-field";

export const ListSelectSub = ({
  sub,
  value,
}: {
  sub: SettingField;
  value: string;
}): JSX.Element => {
  const options = sub.options ?? [];
  const selected = options.includes(value) ? value : (options[0] ?? "");
  return (
    <label class="ext-list-sub">
      <SubLabel label={sub.label} />
      <Select
        variant="dialog"
        class="ext-list-subfield"
        data-subkey={sub.key}
        data-subtype="text"
      >
        {options.map((opt, i) => (
          <option key={opt} value={opt} selected={opt === selected}>
            {sub.optionLabels?.[i] ?? opt}
          </option>
        ))}
      </Select>
    </label>
  );
};
