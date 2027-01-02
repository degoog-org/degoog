import { Select } from "../../../shared/ui/components/primitives/select";
import { Input } from "../../../shared/ui/components/primitives/input";
import { Section } from "../../../shared/ui/components/layout/section";
import { Desc } from "../../../shared/ui/components/forms/desc";
import { SettingGroup } from "../shared/rows/setting-group";
import { SettingRow } from "../shared/rows/setting-row";
import { GroupSection, type PlaygroundGroup } from "./group-section";

const t = window.scopedT("core");

export const PLAYGROUND_IDS = {
  filter: "api-playground-filter",
  source: "api-playground-source",
  paesantTest: "api-playground-paesant-test",
  apiKey: "api-playground-use-api-key",
  apiKeyRow: "api-playground-use-api-key-row",
  groups: "api-playground-groups",
  empty: "api-playground-empty",
} as const;

const SOURCE_FILTERS = ["all", "core", "plugin", "engine"] as const;

export const PlaygroundShell = ({ groups, version }: { groups: PlaygroundGroup[]; version: string }): JSX.Element => (
  <>
    <Desc text={t("api-playground.ui.intro", { version })} />
    <Section
      heading={t("api-playground.ui.options-heading")}
      icon="fa-solid fa-sliders"
      desc={t("api-playground.ui.options-desc")}
    >
      <SettingGroup>
        <SettingRow
          variant="stack"
          label={t("api-playground.ui.filter")}
          forId={PLAYGROUND_IDS.filter}
        >
          <Input
            type="search"
            id={PLAYGROUND_IDS.filter}
            variant="settings"
            autocomplete="off"
            placeholder={t("api-playground.ui.filter-placeholder")}
          />
        </SettingRow>
        <SettingRow
          label={t("api-playground.ui.source")}
          forId={PLAYGROUND_IDS.source}
        >
          <Select
            id={PLAYGROUND_IDS.source}
            variant="settings"
            aria-label={t("api-playground.ui.source")}
          >
            {SOURCE_FILTERS.map((source) => (
              <option value={source}>{t(`api-playground.ui.source-${source}`)}</option>
            ))}
          </Select>
        </SettingRow>
      </SettingGroup>
      <SettingGroup>
        <SettingRow
          variant="switch"
          id={PLAYGROUND_IDS.paesantTest}
          label={t("api-playground.ui.paesant-test")}
          desc={t("api-playground.ui.paesant-test-desc")}
        />
        <div id={PLAYGROUND_IDS.apiKeyRow} hidden={true}>
          <SettingRow
            variant="switch"
            id={PLAYGROUND_IDS.apiKey}
            label={t("api-playground.ui.use-api-key")}
            desc={t("api-playground.ui.use-api-key-desc")}
            checked={true}
          />
        </div>
      </SettingGroup>
    </Section>
    <div id={PLAYGROUND_IDS.groups}>
      {groups.map((group) => (
        <GroupSection group={group} />
      ))}
    </div>
    <p id={PLAYGROUND_IDS.empty} class="settings-desc" hidden={true}>
      {t("api-playground.ui.no-matches")}
    </p>
  </>
);
