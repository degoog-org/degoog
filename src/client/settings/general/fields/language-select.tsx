import { Select } from "../../../../shared/ui/components/primitives/select";
import { BROWSER_LANGUAGE } from "../../../../shared/settings/instance-language";
import { LanguageOptions } from "../../shared/language-options";
import { SettingRow } from "../../shared/rows/setting-row";
import { LANGUAGE_SELECT_ID } from "../toggles";

const t = window.scopedT("core");

export const LanguageSelect = (): JSX.Element => (
  <SettingRow
    label={t("settings-page.server.instance-language-label")}
    forId={LANGUAGE_SELECT_ID}
  >
    <Select id={LANGUAGE_SELECT_ID} variant="settings">
      <option value={BROWSER_LANGUAGE}>{t("settings-page.search-options.engine-origins-instance-default")}</option>
      <LanguageOptions />
    </Select>
  </SettingRow>
);
