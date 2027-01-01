import { Section } from "../../../../../shared/ui/components/layout/section";
import { BROWSER_LANGUAGE } from "../../../../../shared/settings/instance-language";
import { LanguageOptions } from "../../../shared/language-options";
import { SettingGroup } from "../../../shared/rows/setting-group";
import { SettingRow } from "../../../shared/rows/setting-row";
import { SettingSelect } from "../../../shared/rows/setting-select";

const t = window.scopedT("core");

export const LanguageSection = (): JSX.Element => (
  <Section
    id="settings-section-language"
    heading={t("settings-page.server.instance-language-heading")}
    icon="fa-solid fa-language"
    desc={t("settings-page.server.instance-language-desc")}
    collapsible={true}
  >
    <SettingGroup>
      <SettingRow
        label={t("settings-page.server.instance-language-label")}
        desc={t("settings-page.server.instance-language-reload")}
        forId="settings-instance-language"
      >
        <SettingSelect id="settings-instance-language">
          <option value={BROWSER_LANGUAGE}>{t("settings-page.server.instance-language-browser")}</option>
          <LanguageOptions />
        </SettingSelect>
      </SettingRow>
    </SettingGroup>
  </Section>
);
