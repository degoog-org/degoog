import { Icon } from "../../../../../shared/ui/components/primitives/icon";
import { ListSubField } from "./list-sub-field";
import { rowSummary, type ListRow } from "./list-field-data";
import type { SettingField } from "../../../../../shared/settings/setting-field";
import { isFieldVisible } from "../../../../../shared/settings/visible-when";

const t = window.scopedT("core");

export const ListFieldRow = ({
  row,
  itemSchema,
}: {
  row: ListRow;
  itemSchema: SettingField[];
}): JSX.Element => {
  const reorder = t("settings-page.extensions.drag-to-reorder");
  return (
    <div class="ext-list-row">
      <div class="ext-list-row-head">
        <span
          class="degoog-drag-handle ext-list-row-drag"
          data-drag-handle={true}
          tabindex="0"
          role="button"
          title={reorder}
          aria-label={reorder}
        >
          <Icon name="fa-solid fa-grip-vertical" />
        </span>
        <span class="ext-list-row-summary">{rowSummary(row, itemSchema)}</span>
        <button
          type="button"
          class="ext-list-row-edit"
          aria-label={t("settings-page.modal.field-edit-aria")}
        >
          <Icon name="fa-solid fa-pen-to-square" />
        </button>
        <button
          type="button"
          class="ext-list-row-remove"
          aria-label={t("settings-page.modal.field-remove-aria")}
        >
          <Icon name="fa-solid fa-trash" />
        </button>
      </div>
      <div class="ext-list-row-editor" hidden={true}>
        {itemSchema.map((sub) => (
          <div
            key={sub.key}
            class="ext-list-sub-wrap"
            data-subwrap={sub.key}
            hidden={!isFieldVisible(sub, itemSchema, row)}
          >
            <ListSubField sub={sub} row={row} />
          </div>
        ))}
      </div>
    </div>
  );
};
