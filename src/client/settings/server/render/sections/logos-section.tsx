import { Section } from "../../../../../shared/ui/components/layout/section";
import { Button } from "../../../../../shared/ui/components/primitives/button";
import { SettingGroup } from "../../../shared/rows/setting-group";
import { SettingRow } from "../../../shared/rows/setting-row";
import { SettingSwitchRow } from "../../../shared/rows/setting-switch-row";

const t = window.scopedT("core");

export const LogosSection = (): JSX.Element => (
  <Section
    id="settings-section-logos"
    heading={t("settings-page.server.logos-heading")}
    icon="fa-solid fa-palette"
    desc={t("settings-page.server.logos-desc")}
    collapsible={true}
  >
    <SettingGroup>
      <SettingSwitchRow
        id="settings-logos-enabled"
        label={t("settings-page.server.logos-enable")}
        main={true}
        checked={true}
      />
      <SettingRow
        label={t("settings-page.server.logos-today-label")}
        desc={<span id="settings-logos-status"></span>}
        dep="settings-logos-enabled"
      >
        <Button variant="secondary" id="settings-logos-refresh">
          {t("settings-page.update-check.check-now-button")}
        </Button>
      </SettingRow>
    </SettingGroup>
  </Section>
);
