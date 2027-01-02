import { Select } from "../../../../shared/ui/components/primitives/select";
import type { ThemeOption } from "../../../utils/app/theme-choice";
import { SettingRow } from "../../shared/rows/setting-row";
import { THEME_CHOICE_SELECT_ID } from "../toggles";

const t = window.scopedT("core");

const _label = ({ name, isDefault }: ThemeOption): string =>
  isDefault
    ? `${t("settings-page.search-options.engine-origins-instance-default")} (${name})`
    : name;

export const ThemeChoiceSelect = ({ options }: { options: ThemeOption[] }): JSX.Element => (
  <SettingRow
    label={t("settings-page.appearance.theme-label")}
    forId={THEME_CHOICE_SELECT_ID}
  >
    <Select id={THEME_CHOICE_SELECT_ID} variant="settings">
      {options.map((option) => (
        <option key={option.id} value={option.id}>{_label(option)}</option>
      ))}
    </Select>
  </SettingRow>
);
