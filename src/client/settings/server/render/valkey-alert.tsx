import { Section } from "../../../../shared/ui/components/layout/section";

const t = window.scopedT("core");

export const VALKEY_ALERT_ID = "settings-server-valkey-alert";

export const ValkeyAlert = (): JSX.Element => (
  <div id={VALKEY_ALERT_ID} role="alert" hidden={true}>
    <Section
      class="settings-server-alert"
      heading={t("settings-page.server.valkey-unreachable-title")}
      icon="fa-solid fa-triangle-exclamation"
      desc={t("settings-page.server.valkey-unreachable-body")}
    />
  </div>
);
