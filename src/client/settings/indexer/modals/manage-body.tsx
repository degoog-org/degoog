import { Table } from "../../../../shared/ui/components/layout/table";
import { Input } from "../../../../shared/ui/components/primitives/input";
import { Button } from "../../../../shared/ui/components/primitives/button";
import { Checkbox } from "../../../../shared/ui/components/primitives/checkbox";
import { tr } from "../i18n";

export const ManageBody = ({ types }: { types: string[] }): JSX.Element => (
  <>
    <div class="degoog-manage-filters">
      <Input
        type="search"
        id="indexer-manage-search"
        variant="settings"
        placeholder={tr("manage-search-placeholder")}
      />
      <select id="indexer-manage-type" class="degoog-input">
        <option value="">{tr("manage-type-all")}</option>
        {types.map((type) => (
          <option key={type} value={type}>
            {type}
          </option>
        ))}
      </select>
    </div>
    <Table
      variant="manage"
      bodyId="indexer-manage-tbody"
      columns={[
        <Checkbox id="indexer-manage-selectall" class="settings-toggle" aria-label={tr("manage-select-all-aria")} />,
        { "data-col": "query", label: tr("manage-col-query") },
        { "data-col": "type", label: tr("manage-col-type") },
        { "data-col": "title", label: tr("manage-col-title") },
        { "data-col": "score", label: tr("manage-col-score") },
        { "data-col": "actions" },
      ]}
    />
    <p id="indexer-manage-empty" class="settings-desc" hidden={true}></p>
    <div class="degoog-action-row degoog-manage-pager">
      <Button
        type="button"
        variant="secondary"
        id="indexer-manage-prev"
      >
        {tr("manage-prev")}
      </Button>
      <span id="indexer-manage-pageinfo" class="settings-desc"></span>
      <Button
        type="button"
        variant="secondary"
        id="indexer-manage-next"
      >
        {tr("manage-next")}
      </Button>
    </div>
  </>
);
