import { Section } from "../../../../../shared/ui/components/layout/section";
import { SettingGroup } from "../../../shared/rows/setting-group";
import { SettingRow } from "../../../shared/rows/setting-row";

const t = window.scopedT("core");

export const IndexerSection = (): JSX.Element => (
  <Section
    id="settings-section-indexer"
    heading={t("settings-page.server.indexer-heading")}
    icon="fa-solid fa-database"
    desc={t("settings-page.server.indexer-desc")}
    collapsible={true}
  >
    <SettingGroup>
      <SettingRow
        variant="switch"
        id="settings-degoog-indexer-enabled"
        label={t("settings-page.server.indexer-enable")}
        desc={t("settings-page.server.indexer-enable-desc")}
        main={true}
      />
    </SettingGroup>
  </Section>
);
