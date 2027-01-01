import { Section } from "../../../../../shared/ui/components/layout/section";
import { BackupBlock } from "../backup-block";
import { PresetsBlock } from "../presets-block";

const t = window.scopedT("core");

export const ConfigSection = (): JSX.Element => (
  <Section
    id="settings-section-server-presets"
    heading={t("settings-page.server.config.heading")}
    icon="fa-solid fa-sliders"
    desc={t("settings-page.server.config.desc")}
    collapsible={true}
  >
    <PresetsBlock />
    <BackupBlock />
  </Section>
);
