import { Textarea } from "../../../../../shared/ui/components/primitives/textarea";
import { Section } from "../../../../../shared/ui/components/layout/section";
import { SettingGroup } from "../../../shared/rows/setting-group";
import { SettingStackRow } from "../../../shared/rows/setting-stack-row";

const t = window.scopedT("core");

export const CustomCssSection = (): JSX.Element => (
  <Section
    id="settings-section-custom-css"
    heading={t("settings-page.server.custom-css-heading")}
    icon="fa-solid fa-code"
    desc={t("settings-page.server.custom-css-desc")}
    collapsible={true}
  >
    <SettingGroup>
      <SettingStackRow>
        <Textarea
          id="settings-custom-css"
          data-save-key="customCss"
          mono={true}
          rows={8}
          spellcheck="false"
          aria-label={t("settings-page.server.custom-css-label")}
          placeholder={".result-title {\n  color: hotpink !important;\n}"}
        ></Textarea>
      </SettingStackRow>
    </SettingGroup>
  </Section>
);
