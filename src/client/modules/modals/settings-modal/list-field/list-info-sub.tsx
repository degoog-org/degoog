import { Input } from "../../../../../shared/ui/components/primitives/input";
import { RawDogIt } from "../../../../../shared/ui/tribute/rawdogit";
import { SubLabel } from "./list-sub-label";
import { renderMdInline } from "../../../../utils/dom/md";
import type { SettingField } from "../../../../../shared/settings/setting-field";

export const ListInfoSub = ({ sub }: { sub: SettingField }): JSX.Element => {
  const hasValue = sub.default != null && sub.default !== "";
  return (
    <label class="ext-list-sub">
      <SubLabel label={sub.label} />
      {hasValue ? (
        <Input
          variant="dialog"
          type="text"
          value={sub.default ?? ""}
          disabled={true}
        />
      ) : null}
      {sub.description ? (
        <span class="ext-field-desc">
          <RawDogIt html={renderMdInline(sub.description)} />
        </span>
      ) : null}
    </label>
  );
};
