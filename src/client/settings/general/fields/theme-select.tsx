import { Select } from "../../../../shared/ui/components/primitives/select";
import { SettingRow } from "../../shared/rows/setting-row";

const t = window.scopedT("core");

const THEME_OPTIONS = ["system", "light", "dark"] as const;

export const ThemeSelect = (): JSX.Element => (
  <SettingRow label={t("settings-page.appearance.theme-preference-label")} forId="theme-select">
    <Select id="theme-select" variant="settings">
      {THEME_OPTIONS.map((value) => (
        <option key={value} value={value}>
          {t(`settings-page.theme.${value}`)}
        </option>
      ))}
    </Select>
  </SettingRow>
);
