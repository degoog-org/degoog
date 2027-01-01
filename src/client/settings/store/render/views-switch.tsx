import { Tabs } from "../../../../shared/ui/components/navigation/tabs";
import { inCatalog } from "../model";
import { st } from "../format";
import type { StoreActions, StoreState, StoreView } from "../../../types/store-tab";

const _label = (view: StoreView): JSX.Element =>
  view === "repos" ? (
    <>
      <span class="store-view-full">{st("view-repos")}</span>
      <span class="store-view-short">{st("view-repos-short")}</span>
    </>
  ) : (
    <>{st(`view-${view}`)}</>
  );

export const ViewsSwitch = ({
  state,
  actions,
}: {
  state: StoreState;
  actions: StoreActions;
}): JSX.Element => {
  const counts: Record<StoreView, number> = {
    browse: state.items.filter((i) => inCatalog(state, i)).length,
    installed: state.items.filter((i) => i.installed).length,
    repos: state.repos.length,
  };
  const failing = state.repos.some((r) => r.error);
  return (
    <Tabs
      variant="views"
      label={st("views-aria")}
      value={state.view}
      onSelect={(view, focus) => actions.setView(view as StoreView, focus)}
      tabs={(Object.keys(counts) as StoreView[]).map((view) => ({
        value: view,
        label: _label(view),
        count: counts[view],
        alert: view === "repos" && failing ? st("repo-error-aria") : undefined,
      }))}
    />
  );
};
