import { Textarea } from "../../../../shared/ui/components/primitives/textarea";
import { Section } from "../../../../shared/ui/components/layout/section";
import { SettingGroup } from "../../shared/rows/setting-group";
import { SettingRow } from "../../shared/rows/setting-row";
import { IndexerNumRow } from "./indexer-num-row";
import { StatsBlock } from "./stats-block";
import { tr } from "../i18n";

const TEXT_FILTERS = [
  "domain-allowlist",
  "domain-blocklist",
  "word-blocklist",
] as const;

const t = window.scopedT("core");

export const IndexerShell = (): JSX.Element => (
  <>
    <p id="indexer-disabled-note" class="settings-desc" hidden={true}>
      {tr("disabled")}
    </p>
    <Section
      id="indexer-stats-wrap"
      heading={tr("stats-heading")}
      icon="fa-solid fa-chart-simple"
      desc={tr("desc")}
      open={true}
      hidden={true}
      collapsible={true}
    >
      <StatsBlock />
    </Section>
    <Section
      id="indexer-filters-wrap"
      heading={tr("filters-heading")}
      icon="fa-solid fa-filter"
      desc={tr("filters-desc")}
      hidden={true}
      collapsible={true}
    >
      <SettingGroup>
        {TEXT_FILTERS.map((key) => (
          <SettingRow
            variant="stack"
            label={tr(key)}
            desc={tr(`${key}-desc`)}
            forId={`indexer-${key}`}
          >
            <Textarea
              id={`indexer-${key}`}
              mono={true}
              rows={4}
              spellcheck="false"
            ></Textarea>
          </SettingRow>
        ))}
      </SettingGroup>
    </Section>
    <Section
      id="indexer-storage-wrap"
      heading={tr("storage-heading")}
      icon="fa-solid fa-hard-drive"
      desc={tr("storage-desc")}
      hidden={true}
      collapsible={true}
    >
      <SettingGroup>
        <IndexerNumRow name="max-per-search" min={0} max={500} />
        <IndexerNumRow name="max-urls" min={0} />
        <IndexerNumRow name="max-hits" min={0} />
        <IndexerNumRow
          name="max-age-days"
          min={0}
          max={3650}
          unit={t("settings-page.server.unit-days")}
        />
        <SettingRow
          variant="switch"
          id="indexer-prune-enabled"
          label={tr("prune-enabled")}
          desc={tr("prune-enabled-desc")}
        />
      </SettingGroup>
      <SettingGroup>
        <IndexerNumRow name="query-limit" min={1} max={500} />
        <IndexerNumRow name="search-workers" min={1} max={64} />
        <SettingRow
          variant="switch"
          id="indexer-fuzzy-enabled"
          label={tr("fuzzy-enabled")}
          desc={tr("fuzzy-enabled-desc")}
        />
        <IndexerNumRow
          name="ranking-window"
          min={2}
          max={10000}
          unit={tr("ranking-window-unit")}
        />
      </SettingGroup>
    </Section>
    <Section
      id="indexer-favicon-store-wrap"
      heading={tr("favicon-store-heading")}
      icon="fa-solid fa-icons"
      desc={tr("favicon-store-desc")}
      hidden={true}
      collapsible={true}
    >
      <SettingGroup>
        <IndexerNumRow
          name="favicon-store-max-age-days"
          min={1}
          max={3650}
          unit={t("settings-page.server.unit-days")}
        />
      </SettingGroup>
    </Section>
  </>
);
