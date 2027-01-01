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
    <table class="degoog-manage-table">
      <thead>
        <tr>
          <th>
            <Checkbox
              id="indexer-manage-selectall"
              class="settings-toggle"
              aria-label={tr("manage-select-all-aria")}
            />
          </th>
          <th data-col="query">{tr("manage-col-query")}</th>
          <th data-col="type">{tr("manage-col-type")}</th>
          <th data-col="title">{tr("manage-col-title")}</th>
          <th data-col="score">{tr("manage-col-score")}</th>
          <th data-col="actions"></th>
        </tr>
      </thead>
      <tbody id="indexer-manage-tbody"></tbody>
    </table>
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
