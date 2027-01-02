import { Facts } from "../../../../shared/ui/components/layout/facts";
import { Button } from "../../../../shared/ui/components/primitives/button";
import { SettingGroup } from "../../shared/rows/setting-group";
import { SettingRow } from "../../shared/rows/setting-row";
import { tr } from "../i18n";

const STATS = [
  { key: "total-hits", id: "indexer-stat-hits", initial: "0" },
  { key: "total-urls", id: "indexer-stat-urls", initial: "0" },
  { key: "total-queries", id: "indexer-stat-queries", initial: "0" },
  { key: "db-size", id: "indexer-stat-size", initial: "0 B" },
];

const ACTIONS = ["manage", "export", "import"] as const;

export const StatsBlock = (): JSX.Element => (
  <>
    <SettingGroup>
      <Facts
        variant="stats"
        items={STATS.map(({ key, initial, id }) => [tr(key), initial, id])}
      />
    </SettingGroup>
    <SettingGroup>
      <SettingRow variant="stack" label={tr("by-type")}>
        <Facts variant="counts" id="indexer-by-type" />
      </SettingRow>
    </SettingGroup>
    <SettingGroup>
      <div class="settings-actions-row">
        {ACTIONS.map((action) => (
          <Button variant="secondary" id={`indexer-${action}-btn`}>
            {tr(`${action}-btn`)}
          </Button>
        ))}
        <Button variant="secondary" id="indexer-compress-btn" hidden>
          {tr("uncompress-btn")}
        </Button>
        <Button variant="danger" id="indexer-clear-btn">
          {tr("clear-btn")}
        </Button>
      </div>
      <p id="indexer-compress-status" class="settings-desc" role="status" hidden></p>
    </SettingGroup>
  </>
);
