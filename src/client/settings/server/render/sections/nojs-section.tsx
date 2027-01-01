import { Section } from "../../../../../shared/ui/components/layout/section";
import { SettingGroup } from "../../../shared/rows/setting-group";
import { SettingSwitchRow } from "../../../shared/rows/setting-switch-row";

const t = window.scopedT("core");

export const NojsSection = (): JSX.Element => (
  <Section
    id="settings-section-nojs"
    heading={t("settings-page.server.nojs-heading")}
    icon="fa-solid fa-file-code"
    badge={t("settings-page.extensions.compat-experimental")}
    desc={t("settings-page.server.nojs-desc")}
    collapsible={true}
  >
    <SettingGroup>
      <SettingSwitchRow id="settings-nojs-enabled" label={t("settings-page.server.nojs-enable")} main={true} />
      <SettingSwitchRow
        id="settings-nojs-css-check"
        label={t("settings-page.server.nojs-css-check-enable")}
        desc={t("settings-page.server.nojs-css-check-desc")}
        dep="settings-nojs-enabled"
      />
    </SettingGroup>
  </Section>
);
