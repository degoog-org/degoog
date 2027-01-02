import { Textarea } from "../../../../../shared/ui/components/primitives/textarea";
import { Select } from "../../../../../shared/ui/components/primitives/select";
import { Input } from "../../../../../shared/ui/components/primitives/input";
import { Section } from "../../../../../shared/ui/components/layout/section";
import { Icon } from "../../../../../shared/ui/components/primitives/icon";
import { ENGINE_ORIGIN_DISPLAY_VALUES } from "../../../../../shared/engines/engine-origins";
import { RESULT_COMPRESSION_VALUES } from "../../../../../shared/result-compression";
import { SettingGroup } from "../../../shared/rows/setting-group";
import { SettingRow } from "../../../shared/rows/setting-row";

const t = window.scopedT("core");

export const SearchOptionsSection = (): JSX.Element => (
  <Section
    id="settings-section-search-options"
    heading={t("settings-page.server.search-options-heading")}
    icon="fa-solid fa-arrow-down-1-9"
    desc={t("settings-page.server.search-options-desc")}
    collapsible={true}
  >
    <SettingGroup>
      <SettingRow
        variant="switch"
        id="settings-infinite-scroll-enabled"
        label={t("settings-page.server.infinite-scroll-enable")}
        desc={t("settings-page.server.infinite-scroll-enable-desc")}
        main={true}
      />
    </SettingGroup>
    <SettingGroup>
      <SettingRow
        label={t("settings-page.server.engine-origins-label")}
        desc={t("settings-page.server.engine-origins-desc")}
        forId="settings-engine-origin-display"
      >
        <Select id="settings-engine-origin-display" variant="settings">
          {ENGINE_ORIGIN_DISPLAY_VALUES.map((value) => (
            <option value={value}>{t(`settings-page.server.engine-origins-${value}`)}</option>
          ))}
        </Select>
      </SettingRow>
    </SettingGroup>
    <SettingGroup>
      <SettingRow
        variant="switch"
        id="settings-languages-enabled"
        label={t("settings-page.server.languages-toggle")}
        desc={t("settings-page.server.languages-desc")}
        main={true}
      />
      <SettingRow
        variant="stack"
        label={t("settings-page.server.languages-codes-label")}
        desc={t("settings-page.server.one-per-line")}
        forId="settings-languages"
        dep="settings-languages-enabled"
      >
        <Textarea
          id="settings-languages"
          data-save-key="languages"
          mono={true}
          rows={5}
          spellcheck="false"
          placeholder={"en\nit\nde"}
        ></Textarea>
      </SettingRow>
    </SettingGroup>
    <SettingGroup>
      <SettingRow
        variant="switch"
        id="settings-streaming-enabled"
        label={t("settings-page.server.streaming-enable")}
        desc={t("settings-page.server.streaming-desc")}
        main={true}
      />
      <SettingRow
        variant="stack"
        id="settings-streaming-types-row"
        label={t("settings-page.server.streaming-types-label")}
        desc={<span id="settings-streaming-types-count"></span>}
        dep="settings-streaming-enabled"
      >
        <span class="settings-filter" id="settings-streaming-types-filter-wrap" hidden={true}>
          <Icon name="fa-solid fa-magnifying-glass" hidden={true} />
          <Input
            type="search"
            variant="settings"
            id="settings-streaming-types-filter"
            placeholder={t("settings-page.server.streaming-types-filter")}
            aria-label={t("settings-page.server.streaming-types-filter")}
          />
        </span>
        <div id="settings-streaming-type-checks" class="settings-type-grid"></div>
      </SettingRow>
      <SettingRow
        variant="switch"
        id="settings-streaming-auto-retry"
        label={t("settings-page.server.streaming-auto-retry")}
        dep="settings-streaming-enabled"
      />
      <SettingRow
        label={t("settings-page.server.streaming-max-retries-label")}
        forId="settings-streaming-max-retries"
        dep="settings-streaming-auto-retry"
      >
        <Input
          type="number"
          id="settings-streaming-max-retries"
          data-save-key="streamingMaxRetries"
          min={1}
          max={5}
          placeholder="2"
        />
      </SettingRow>
      <SettingRow
        label={t("settings-page.server.streaming-panels-max-wait-label")}
        desc={t("settings-page.server.streaming-panels-max-wait-desc")}
        forId="settings-streaming-panels-max-wait"
        dep="settings-streaming-enabled"
      >
        <Input
          type="number"
          id="settings-streaming-panels-max-wait"
          data-save-key="streamingPanelsMaxWaitMs"
          unit="ms"
          min={0}
          max={60000}
          placeholder="4000"
        />
      </SettingRow>
    </SettingGroup>
    <SettingGroup>
      <SettingRow
        label={t("settings-page.server.result-compression-label")}
        desc={t("settings-page.server.result-compression-desc")}
        forId="settings-result-compression"
      >
        <Select id="settings-result-compression" variant="settings">
          {RESULT_COMPRESSION_VALUES.map((value) => (
            <option value={value}>{t(`settings-page.server.result-compression-${value}`)}</option>
          ))}
        </Select>
      </SettingRow>
    </SettingGroup>
  </Section>
);
