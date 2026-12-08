import { Desc } from "../../../shared/ui/components/forms/desc";
import { ServerSection } from "../server/render/server-section";
import { SettingGroup } from "../shared/rows/setting-group";
import { SettingRow } from "../shared/rows/setting-row";
import { SettingSelect } from "../shared/rows/setting-select";
import { SettingStackRow } from "../shared/rows/setting-stack-row";
import { SettingSwitchRow } from "../shared/rows/setting-switch-row";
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

export const SOURCE_FILTERS = ["all", "core", "plugin", "engine"] as const;

export const PlaygroundShell = ({ groups, version }: { groups: PlaygroundGroup[]; version: string }): JSX.Element => (
  <>
    <Desc text={t("api-playground.ui.intro", { version })} />
    <ServerSection
      heading="api-playground.ui.options-heading"
      icon="fa-solid fa-sliders"
      desc="api-playground.ui.options-desc"
      collapsible={false}
    >
      <SettingGroup>
        <SettingStackRow label={t("api-playground.ui.filter")} forId={PLAYGROUND_IDS.filter}>
          <input
            type="search"
            id={PLAYGROUND_IDS.filter}
            class="degoog-input"
            autocomplete="off"
            placeholder={t("api-playground.ui.filter-placeholder")}
          />
        </SettingStackRow>
        <SettingRow label={t("api-playground.ui.source")} forId={PLAYGROUND_IDS.source}>
          <SettingSelect id={PLAYGROUND_IDS.source} label={t("api-playground.ui.source")}>
            {SOURCE_FILTERS.map((source) => (
              <option value={source}>{t(`api-playground.ui.source-${source}`)}</option>
            ))}
          </SettingSelect>
        </SettingRow>
      </SettingGroup>
      <SettingGroup>
        <SettingSwitchRow
          id={PLAYGROUND_IDS.paesantTest}
          label={t("api-playground.ui.paesant-test")}
          desc={t("api-playground.ui.paesant-test-desc")}
        />
        <div id={PLAYGROUND_IDS.apiKeyRow} hidden={true}>
          <SettingSwitchRow
            id={PLAYGROUND_IDS.apiKey}
            label={t("api-playground.ui.use-api-key")}
            desc={t("api-playground.ui.use-api-key-desc")}
            checked={true}
          />
        </div>
      </SettingGroup>
    </ServerSection>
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
