import { SidebarAccordion } from "../../../../shared/ui/components/layout/sidebar-accordion";
import { EngineStatRow } from "../../../../shared/ui/components/search/engine-stat-row";
import { state } from "../../../state";
import {
  compareEngineTimings,
  DEGOOG_ENGINE_NAME,
} from "../../../../shared/search-types";
import { engineCount } from "../../../utils/search/engine-stats/engine-failure";
import { originSlot } from "../../../utils/search/engine-stats/engine-origins";
import { PanelTemplate, themedPanel } from "../../../utils/dom/themed-panel";
import { raw } from "../../../../shared/ui/tribute/rawdogit";
import { enginePanelContext } from "./engine-panel-context";
import type { EngineTimingWithPage } from "../../../utils/search/engine-stats/engine-stats";

const t = window.scopedT("themes/degoog");

export const EngineStatsPanel = ({
  timings,
}: {
  timings: EngineTimingWithPage[];
}): JSX.Element | null => {
  if (!state.displayEnginePerformance || timings.length === 0) return null;

  const themed = themedPanel(
    PanelTemplate.Engines,
    enginePanelContext(timings, false),
    "engine-performance-panel",
  );
  if (themed) return <>{raw(themed.outerHTML)}</>;

  return (
    <SidebarAccordion
      title={t("search-templates.sidebar.engine-performance")}
      class="engine-performance-panel"
    >
      {[...timings].sort(compareEngineTimings).map((et) => {
        const isDegoog = et.name === DEGOOG_ENGINE_NAME;
        const failed = !!et.status && et.status !== "ok";
        const resultsLabel = t("search-templates.sidebar.results", {
          count: String(et.resultCount),
        });
        const count = isDegoog
          ? t("search-templates.sidebar.from-index", {
              count: String(et.resultCount),
            })
          : engineCount(et, resultsLabel);
        const failureText = et.failedPage
          ? ` · ${t("search-templates.sidebar.page-failed", { page: String(et.failedPage) })}`
          : "";
        const retryEngine = isDegoog ? undefined : (et.id ?? et.name);
        return (
          <EngineStatRow
            key={et.id ?? et.name}
            statusClass={!isDegoog && failed ? "engine-failed" : ""}
            origin={originSlot(et.name, et.id)}
            name={et.name}
            meta={[count, failureText, ` · ${et.time}ms`]}
          >
            {retryEngine ? (
              <a
                class="engine-retry-link degoog-link"
                data-engine={retryEngine}
                data-page={et.failedPage ?? state.currentPage}
                role="button"
                tabindex="0"
                data-press
              >
                {t("search-templates.sidebar.retry")}
              </a>
            ) : null}
          </EngineStatRow>
        );
      })}
    </SidebarAccordion>
  );
};
