import { Input } from "../../../../../shared/ui/components/primitives/input";
import { SubLabel } from "./list-sub-label";
import { HEX_RE, DEFAULT_HEX, normalizeHex } from "../fields/field-widgets";
import type { SettingField } from "../../../../../shared/settings/setting-field";

export const ListHexSub = ({
  sub,
  value,
}: {
  sub: SettingField;
  value: string;
}): JSX.Element => {
  const hex = value && HEX_RE.test(value) ? value : sub.default || DEFAULT_HEX;
  return (
    <div class="ext-list-sub">
      <SubLabel label={sub.label} />
      <div class="ext-field-hex">
        <Input
          variant="dialog"
          class="ext-list-subfield ext-list-hex-text"
          type="text"
          data-subkey={sub.key}
          data-subtype="text"
          value={hex}
          placeholder={sub.placeholder || DEFAULT_HEX}
          autocomplete="off"
        />
        <input
          class="ext-field-hex-color ext-list-hex-color"
          type="color"
          value={normalizeHex(hex)}
          aria-label={sub.label}
        />
      </div>
    </div>
  );
};
