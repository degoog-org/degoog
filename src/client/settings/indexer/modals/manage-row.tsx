import { Icon } from "../../../../shared/ui/components/primitives/icon";
import { tr } from "../i18n";
import type { IndexerHitRow } from "../../../../shared/indexer";
import { linkHref } from "../../../../shared/utils/url";

export const ManageRow = ({ row }: { row: IndexerHitRow }): JSX.Element => (
  <tr>
    <td>
      <label class="degoog-checkbox-wrap">
        <input
          type="checkbox"
          class="indexer-manage-check settings-toggle"
          value={String(row.id)}
          data-type={row.engine_type}
          aria-label={tr("manage-select-row-aria")}
        />
        <span class="degoog-checkbox">
          <Icon name="fa-solid fa-check" />
        </span>
      </label>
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
      <button
        type="button"
        class="degoog-icon-btn indexer-manage-del"
        data-id={String(row.id)}
        data-type={row.engine_type}
        aria-label={tr("manage-delete")}
      >
        <Icon name="fa-solid fa-trash" />
      </button>
    </td>
  </tr>
);
