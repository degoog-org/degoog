import { Textarea } from "../../../../../shared/ui/components/primitives/textarea";
import { SubLabel } from "./list-sub-label";
import type { SettingField } from "../../../../../shared/settings/setting-field";

export const ListTextareaSub = ({
  sub,
  value,
}: {
  sub: SettingField;
  value: string;
}): JSX.Element => (
  <label class="ext-list-sub">
    <SubLabel label={sub.label} />
    <Textarea
      variant="dialog"
      class="ext-list-subfield"
      data-subkey={sub.key}
      data-subtype="text"
      rows={2}
      placeholder={sub.placeholder || ""}
      autocomplete="off"
    >
      {value}
    </Textarea>
  </label>
);
