import { CardAction } from "./card-action";
import { hasUpdate, itemId } from "../../model";
import { st } from "../../format";
import type { StoreActions, StoreItem, StoreState } from "../../../../types/store-tab";

export const CardActions = ({
  item,
  state,
  actions,
}: {
  item: StoreItem;
  state: StoreState;
  actions: StoreActions;
}): JSX.Element | null => {
  if (state.busy.has(itemId(item))) return null;
  const disabled = state.updatingAll;
  const { name } = item;
  if (!item.installed && !item.orphaned)
    return (
      <CardAction
        icon="fa-download"
        tooltip={st("install")}
        label={st("install-aria", { name })}
        class="store-icon-btn--go"
        disabled={disabled}
        onClick={() => actions.install(item)}
      />
    );
  return (
    <>
      {hasUpdate(item) ? (
        <CardAction
          icon="fa-arrow-up"
          tooltip={st("update")}
          label={st("update-aria", { name })}
          class="store-icon-btn--go"
          disabled={disabled}
          onClick={() => actions.update(item)}
        />
      ) : null}
      <CardAction
        icon="fa-trash-can"
        tooltip={st("delete")}
        label={st("delete-aria", { name })}
        class={
          item.orphaned
            ? "store-icon-btn--danger"
            : "store-icon-btn--danger store-btn-uninstall"
        }
        disabled={disabled}
        onClick={() => actions.delete(item)}
      />
    </>
  );
};
