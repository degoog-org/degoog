import type { TableColumn } from "../../../../shared/ui/components/layout/table-column";
import { TableRow } from "../../../../shared/ui/components/layout/table-row";
import { Button } from "../../../../shared/ui/components/primitives/button";
import { Checkbox } from "../../../../shared/ui/components/primitives/checkbox";
import { Icon } from "../../../../shared/ui/components/primitives/icon";
import { tr } from "../i18n";
import type { IndexerHitRow } from "../../../../shared/indexer";
import { linkHref } from "../../../../shared/utils/url";

const COLUMNS: TableColumn[] = [
  {},
  {},
  {},
  {},
  { class: "degoog-manage-score" },
];

export const ManageRow = ({ row }: { row: IndexerHitRow }): JSX.Element => (
  <TableRow
    columns={COLUMNS}
    cells={[
      <Checkbox
        class="indexer-manage-check settings-toggle"
        value={String(row.id)}
        data-type={row.engine_type}
        aria-label={tr("manage-select-row-aria")}
      />,
      row.query_norm,
      row.engine_type,
      <a href={linkHref(row.url)} target="_blank" rel="noopener noreferrer">
        {row.title || row.url}
      </a>,
      Number.isFinite(row.score) ? row.score.toFixed(2) : "-",
      <Button
        type="button"
        variant="icon"
        class="indexer-manage-del"
        data-id={String(row.id)}
        data-type={row.engine_type}
        aria-label={tr("manage-delete")}
      >
        <Icon name="fa-solid fa-trash" />
      </Button>,
    ]}
  />
);
