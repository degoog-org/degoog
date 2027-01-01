import { Switch } from "../../../../../shared/ui/components/primitives/switch";
import { SubLabel } from "./list-sub-label";
import type { SettingField } from "../../../../../shared/settings/setting-field";

export const ListToggleSub = ({
  sub,
  value,
}: {
  sub: SettingField;
  value: string;
}): JSX.Element => (
  <label class="ext-list-sub ext-list-sub--toggle">
    <SubLabel label={sub.label} />
    <Switch
      variant="field"
      class="ext-list-subfield"
      data-subkey={sub.key}
      data-subtype="toggle"
      checked={value === "true"}
    />
  </label>
);
