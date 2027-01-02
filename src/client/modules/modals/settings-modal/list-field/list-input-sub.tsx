import { Input } from "../../../../../shared/ui/components/primitives/input";
import { SubLabel } from "./list-sub-label";
import type { SettingField } from "../../../../../shared/settings/setting-field";

const _inputTypeFor = (type: SettingField["type"]): string => {
  if (type === "url") return "url";
  if (type === "number") return "number";
  if (type === "password") return "password";
  return "text";
};

export const ListInputSub = ({
  sub,
  value,
}: {
  sub: SettingField;
  value: string;
}): JSX.Element => (
  <label class="ext-list-sub">
    <SubLabel label={sub.label} />
    <Input
      variant="dialog"
      class="ext-list-subfield"
      type={_inputTypeFor(sub.type)}
      data-subkey={sub.key}
      data-subtype="text"
      value={value}
      placeholder={sub.placeholder || ""}
      autocomplete="off"
    />
  </label>
);
