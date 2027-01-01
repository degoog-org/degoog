import { Button } from "../../../../shared/ui/components/primitives/button";
import { Checkbox } from "../../../../shared/ui/components/primitives/checkbox";
import { Icon } from "../../../../shared/ui/components/primitives/icon";
import { tr } from "../i18n";
import type { IndexerHitRow } from "../../../../shared/indexer";
import { linkHref } from "../../../../shared/utils/url";

export const ManageRow = ({ row }: { row: IndexerHitRow }): JSX.Element => (
  <tr>
    <td>
      <Checkbox
        class="indexer-manage-check settings-toggle"
        value={String(row.id)}
        data-type={row.engine_type}
        aria-label={tr("manage-select-row-aria")}
      />
    </td>
    <td>{row.query_norm}</td>
    <td>{row.engine_type}</td>
    <td>
      <a href={linkHref(row.url)} target="_blank" rel="noopener noreferrer">
        {row.title || row.url}
      </a>
    </td>
    <td class="degoog-manage-score">
      {Number.isFinite(row.score) ? row.score.toFixed(2) : "-"}
    </td>
    <td>
      <Button
        type="button"
        variant="icon"
        class="indexer-manage-del"
        data-id={String(row.id)}
        data-type={row.engine_type}
        aria-label={tr("manage-delete")}
      >
        <Icon name="fa-solid fa-trash" />
      </Button>
    </td>
  </tr>
);
