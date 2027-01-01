import { Section } from "../../../../../shared/ui/components/layout/section";
import { SettingGroup } from "../../../shared/rows/setting-group";
import { SettingRow } from "../../../shared/rows/setting-row";

const t = window.scopedT("core");

export const CompatSection = (): JSX.Element => (
  <Section
    id="settings-section-searx"
    heading={t("settings-page.server.compat-heading")}
    icon="fa-solid fa-flask"
    desc={t("settings-page.server.compat-desc")}
    badge={t("settings-page.extensions.compat-experimental")}
    collapsible={true}
  >
    <SettingGroup>
      <SettingRow
        variant="switch"
        id="settings-searx-compat-enabled"
        label={t("settings-page.server.searx-enable")}
        desc={t("settings-page.server.searx-enable-desc")}
      />
      <SettingRow
        variant="switch"
        id="settings-searx-api-enabled"
        label={t("settings-page.server.searx-api-enable")}
        desc={t("settings-page.server.searx-api-enable-desc")}
      />
      <SettingRow
        variant="switch"
        id="settings-fourget-compat-enabled"
        label={t("settings-page.server.4get-enable")}
        desc={t("settings-page.server.4get-enable-desc")}
      />
    </SettingGroup>
  </Section>
);
