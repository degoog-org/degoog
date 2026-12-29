import type { ThemeOption } from "../../../utils/app/theme-choice";
import { SettingRow } from "../../shared/rows/setting-row";
import { SettingSelect } from "../../shared/rows/setting-select";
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
    <SettingSelect id={THEME_CHOICE_SELECT_ID}>
      {options.map((option) => (
        <option key={option.id} value={option.id}>{_label(option)}</option>
      ))}
    </SettingSelect>
  </SettingRow>
);
