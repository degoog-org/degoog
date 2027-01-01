import { Textarea } from "../../../../../shared/ui/components/primitives/textarea";
import { Section } from "../../../../../shared/ui/components/layout/section";
import { SettingGroup } from "../../../shared/rows/setting-group";
import { SettingStackRow } from "../../../shared/rows/setting-stack-row";
import { SettingSwitchRow } from "../../../shared/rows/setting-switch-row";

const t = window.scopedT("core");

export const PrivacySection = (): JSX.Element => (
  <Section
    id="settings-section-privacy"
    heading={t("settings-page.server.privacy-heading")}
    icon="fa-solid fa-user-shield"
    desc={t("settings-page.server.privacy-desc")}
    collapsible={true}
  >
    <SettingGroup>
      <SettingSwitchRow
        id="settings-block-client-leaks"
        label={t("settings-page.server.block-client-leaks")}
        desc={t("settings-page.server.block-client-leaks-desc")}
        main={true}
      />
    </SettingGroup>
    <SettingGroup>
      <SettingSwitchRow
        id="settings-image-proxy-jpeg-xl"
        label={t("settings-page.server.image-proxy-jpeg-xl")}
        desc={t("settings-page.server.image-proxy-jpeg-xl-desc")}
        main={true}
      />
    </SettingGroup>
    <SettingGroup>
      <SettingSwitchRow
        id="settings-image-proxy-allow-local"
        label={t("settings-page.server.image-proxy-allow-local")}
        desc={t("settings-page.server.image-proxy-allow-local-desc")}
        main={true}
      />
      <SettingStackRow
        label={t("settings-page.server.image-proxy-allow-list-label")}
        desc={t("settings-page.server.image-proxy-allow-list-desc")}
        forId="settings-image-proxy-allow-list"
        dep="settings-image-proxy-allow-local"
      >
        <Textarea
          id="settings-image-proxy-allow-list"
          data-save-key="imageProxyAllowList"
          mono={true}
          rows={3}
          spellcheck="false"
          placeholder={"^192\\.168\\.\n^10\\.\njellyfin\\.lan"}
        ></Textarea>
      </SettingStackRow>
    </SettingGroup>
    <SettingGroup>
      <SettingStackRow
        label={t("settings-page.server.privacy-policy-label")}
        desc={t("settings-page.server.privacy-policy-desc")}
        forId="settings-privacy-policy"
      >
        <Textarea
          id="settings-privacy-policy"
          data-save-key="privacyPolicy"
          variant="settings"
          rows={6}
          placeholder={t("settings-page.server.privacy-policy-placeholder")}
        ></Textarea>
      </SettingStackRow>
    </SettingGroup>
  </Section>
);
