import { compareEngineTimings, DEGOOG_ENGINE_NAME } from "../../../../shared/search-types";
import type { StreamingTiming } from "../../../../shared/streams/search-stream";
import { state } from "../../../state";
import { engineFailureText } from "../../../utils/search/engine-stats/engine-failure";
import type { EngineTimingWithPage } from "../../../utils/search/engine-stats/engine-stats";

const t = window.scopedT("themes/degoog");

const RETRYING_COUNT = -1;

type AnyTiming = EngineTimingWithPage & Partial<Pick<StreamingTiming, "emitting">>;

const _engine = (et: AnyTiming, live: boolean): Record<string, unknown> => {
  const isIndex = et.name === DEGOOG_ENGINE_NAME;
  const busy = !!et.emitting || et.resultCount === RETRYING_COUNT;
  const failed = !isIndex && !busy && !!et.status && et.status !== "ok";
  const results = Math.max(0, et.resultCount);
  const label = isIndex ? "from-index" : "results";
  return {
    id: et.id ?? et.name,
    name: et.name,
    results,
    results_label: t(`search-templates.sidebar.${label}`, { count: String(results) }),
    time: et.time,
    page: et.failedPage ?? state.currentPage,
    failed_page: et.failedPage ?? "",
    reason: engineFailureText(et),
    is_index: isIndex,
    busy,
    failed,
    can_retry: !live && !isIndex,
  };
};

export const enginePanelContext = (
  timings: AnyTiming[],
  live: boolean,
): Record<string, unknown> => ({
  title: t("search-templates.sidebar.engine-performance"),
  retry: t("search-templates.sidebar.retry"),
  retrying: t("search-templates.sidebar.retrying"),
  live,
  engines: [...timings].sort(compareEngineTimings).map((et) => _engine(et, live)),
});
