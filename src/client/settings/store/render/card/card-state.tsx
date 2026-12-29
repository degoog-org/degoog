import { BusyLabel } from "../busy-label";
import { FaIcon } from "../fa-icon";
import { itemId } from "../../model";
import { st } from "../../format";
import type { StoreItem, StoreState } from "../../../../types/store-tab";

export const CardState = ({
  item,
  state,
}: {
  item: StoreItem;
  state: StoreState;
}): JSX.Element | null => {
  const id = itemId(item);
  const busy = state.busy.get(id);
  if (busy)
    return (
      <span key="state" class="store-state">
        <BusyLabel label={st(`busy-${busy}`)} />
      </span>
    );
  const fail = state.failed.get(id);
  if (fail)
    return <span key="state" class="store-state store-danger">{st(`${fail.verb}-failed`)}</span>;
  if (!state.justInstalled.has(id)) return null;
  return (
    <span key="state" class="store-state">
      <FaIcon name="fa-check" class="store-ok" />
      {st("installed")}
    </span>
  );
};
