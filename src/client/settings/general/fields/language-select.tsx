import { BROWSER_LANGUAGE } from "../../../../shared/settings/instance-language";
import { LanguageOptions } from "../../shared/language-options";
import { SettingRow } from "../../shared/rows/setting-row";
import { SettingSelect } from "../../shared/rows/setting-select";
import { LANGUAGE_SELECT_ID } from "../toggles";

const t = window.scopedT("core");

export const LanguageSelect = (): JSX.Element => (
  <SettingRow
    label={t("settings-page.server.instance-language-label")}
    desc={t("settings-page.appearance.language-desc")}
    forId={LANGUAGE_SELECT_ID}
  >
    <SettingSelect id={LANGUAGE_SELECT_ID}>
      <option value={BROWSER_LANGUAGE}>{t("settings-page.search-options.engine-origins-instance-default")}</option>
      <LanguageOptions />
    </SettingSelect>
  </SettingRow>
);
