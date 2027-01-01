import { Input } from "../../../../../shared/ui/components/primitives/input";
import { Section } from "../../../../../shared/ui/components/layout/section";
import { SettingGroup } from "../../../shared/rows/setting-group";
import { SettingRow } from "../../../shared/rows/setting-row";
import { RateRow } from "../rate-row";

const t = window.scopedT("core");

export const RateLimitSection = (): JSX.Element => (
  <Section
    id="settings-section-rate-limit"
    heading={t("settings-page.server.rate-limit-heading")}
    icon="fa-solid fa-clock"
    desc={t("settings-page.server.rate-limit-desc")}
    collapsible={true}
  >
    <SettingGroup id="settings-rate-limit-options">
      <SettingRow
        variant="switch"
        id="settings-rate-limit-enabled"
        label={t("settings-page.server.rate-limit-enable")}
        desc={t("settings-page.server.rate-limit-defaults")}
        main={true}
      />
      <RateRow
        label={t("settings-page.server.rate-limit-burst")}
        maxId="settings-rate-limit-burst-max"
        windowId="settings-rate-limit-burst-window"
        maxPlaceholder="15"
        windowPlaceholder="20"
        dep="settings-rate-limit-enabled"
      />
      <RateRow
        label={t("settings-page.server.rate-limit-long")}
        maxId="settings-rate-limit-long-max"
        windowId="settings-rate-limit-long-window"
        maxPlaceholder="150"
        windowPlaceholder="600"
        dep="settings-rate-limit-enabled"
      />
    </SettingGroup>
    <SettingGroup id="settings-rate-limit-suggest-options">
      <SettingRow
        variant="switch"
        id="settings-rate-limit-suggest-enabled"
        label={t("settings-page.server.rate-limit-suggest-enable")}
        desc={t("settings-page.server.rate-limit-suggest-defaults")}
        main={true}
      />
      <RateRow
        label={t("settings-page.server.rate-limit-burst")}
        maxId="settings-rate-limit-suggest-burst-max"
        windowId="settings-rate-limit-suggest-burst-window"
        maxPlaceholder="60"
        windowPlaceholder="20"
        dep="settings-rate-limit-suggest-enabled"
      />
      <RateRow
        label={t("settings-page.server.rate-limit-long")}
        maxId="settings-rate-limit-suggest-long-max"
        windowId="settings-rate-limit-suggest-long-window"
        maxPlaceholder="120"
        windowPlaceholder="60"
        dep="settings-rate-limit-suggest-enabled"
      />
    </SettingGroup>
    <SettingGroup>
      <SettingRow
        label={t("settings-page.server.ac-debounce")}
        desc={t("settings-page.server.ac-debounce-desc")}
        forId="settings-ac-debounce-ms"
      >
        <Input
          type="number"
          id="settings-ac-debounce-ms"
          data-save-key="acDebounceMs"
          min={0}
          max={2000}
          placeholder="150"
          unit="ms"
        />
      </SettingRow>
      <SettingRow
        label={t("settings-page.server.request-body-max")}
        desc={t("settings-page.server.request-body-max-desc")}
        forId="settings-request-body-max-kb"
      >
        <Input
          type="number"
          id="settings-request-body-max-kb"
          data-save-key="requestBodyMaxKb"
          min={0}
          max={131072}
          unit="KB"
        />
      </SettingRow>
    </SettingGroup>
  </Section>
);
