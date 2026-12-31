import type { Context } from "hono";
import {
  buildOriginLookup,
  DEFAULT_ENGINE_ORIGIN_DISPLAY,
  emptyOriginLookup,
  EngineOriginDisplay,
  findOrigin,
  isOriginDisplay,
  type OriginLookup,
} from "../../../shared/engines/engine-origins";
import {
  compareEngineTimings,
  DEGOOG_ENGINE_NAME,
  type EngineTiming,
  type SlotPanel,
} from "../../../shared/search-types";
import { listEngines } from "../../extensions/engines/catalog";
import type { Translate } from "../../types/extension";
import { logger } from "../../utils/logger";
import { asString } from "../../utils/settings/plugin-settings";
import { getInstanceSettings } from "../../utils/settings/server-settings";
import {
  nojsPostsSearches,
  nojsSearchAction,
  RETRY_PARAM,
  retryHref,
  searchParams,
  type NojsQuery,
} from "../links";
import { PostForm } from "../post-form";
import { renderHtml } from "../../../shared/ui/tribute/html";
import { RawDogIt } from "../../../shared/ui/tribute/rawdogit";
import { EngineOriginSlot } from "./engine-origin-slot";
import { EngineStatReason } from "../../../shared/ui/components/search/engine-stat-reason";
import { EngineStatRow } from "../../../shared/ui/components/search/engine-stat-row";
import { NojsAccordion } from "./nojs-accordion";
import {
  SIDEBAR_ACCORDION_CLASS,
  sidebarAccordionClass,
} from "../../../shared/ui/components/layout/sidebar-accordion";
import type { Child } from "../../../shared/ui/tribute/types";

const ENGINE_PERFORMANCE_CLASS = sidebarAccordionClass("engine-performance-panel");

const _originMode = async (): Promise<EngineOriginDisplay> => {
  const settings = await getInstanceSettings();
  const value = asString(settings.engineOriginDisplay);
  return isOriginDisplay(value) ? value : DEFAULT_ENGINE_ORIGIN_DISPLAY;
};

const _lookupOrigins = async (): Promise<OriginLookup> => {
  try {
    return buildOriginLookup(await listEngines());
  } catch (err) {
    logger.warn("nojs", "could not read engine origins for the sidebar", err);
    return emptyOriginLookup();
  }
};

const _originSlot = (
  timing: EngineTiming,
  origins: OriginLookup,
  mode: EngineOriginDisplay,
  locale: string,
  t: Translate,
): Child => {
  if (mode === EngineOriginDisplay.Off) return null;
  const origin = findOrigin(origins, timing.id, timing.name);
  if (!origin) return null;
  return (
    <EngineOriginSlot
      origin={origin}
      mode={mode}
      engineName={timing.name}
      engineId={timing.id}
      label={String(
        t(
          "search-templates.sidebar.engine-origin",
          { source: origin.label },
          locale,
        ),
      )}
    />
  );
};

const _failureText = (
  timing: EngineTiming,
  locale: string,
  t: Translate,
): string => {
  if (!timing.status || timing.status === "ok") return "";
  const key = `search-templates.sidebar.failure-reasons.${timing.status}`;
  const mapped = String(t(key, undefined, locale));
  const base =
    mapped === key
      ? String(
          t(
            "search-templates.sidebar.failure-reasons.unknown",
            undefined,
            locale,
          ),
        )
      : mapped;
  return timing.httpStatus ? `${base} (${timing.httpStatus})` : base;
};

const _countNode = (
  timing: EngineTiming,
  label: string,
  locale: string,
  t: Translate,
): Child => {
  const reason = _failureText(timing, locale, t);
  if (!reason) return label;
  return <EngineStatReason reason={reason} label={label} />;
};

export const renderNojsKnowledgePanels = (
  panels: SlotPanel[],
  locale: string,
  t: Translate,
): string =>
  panels
    .map((panel) =>
      renderHtml(
        <NojsAccordion
          class={SIDEBAR_ACCORDION_CLASS}
          slot={panel.id}
          title={
            panel.title ??
            String(t("search-templates.sidebar.info", undefined, locale))
          }
        >
          <RawDogIt html={panel.html} />
        </NojsAccordion>,
      ),
    )
    .join("");

const RETRY_FORM_ID = "nojs-retry-form";

export const renderNojsSidebar = async (
  c: Context,
  query: NojsQuery,
  timings: EngineTiming[],
  canRetry: boolean,
  locale: string,
  t: Translate,
): Promise<string> => {
  if (timings.length === 0) return "";

  const mode = await _originMode();
  const origins =
    mode === EngineOriginDisplay.Off
      ? emptyOriginLookup()
      : await _lookupOrigins();

  const post = canRetry && (await nojsPostsSearches(c));
  const retryLabel = String(t("search-templates.sidebar.retry", undefined, locale));

  const rows = [...timings].sort(compareEngineTimings).map((timing) => {
    const isDegoog = timing.name === DEGOOG_ENGINE_NAME;
    const failed = !!timing.status && timing.status !== "ok";
    const count = String(timing.resultCount);
    const countNode: Child = isDegoog
      ? String(t("search-templates.sidebar.from-index", { count }, locale))
      : _countNode(
          timing,
          String(t("search-templates.sidebar.results", { count }, locale)),
          locale,
          t,
        );
    const engine = isDegoog || !canRetry ? undefined : (timing.id ?? timing.name);
    return (
      <EngineStatRow
        statusClass={!isDegoog && failed ? "engine-failed" : ""}
        origin={_originSlot(timing, origins, mode, locale, t)}
        name={timing.name}
        meta={
          <>
            {countNode}
            {` · ${timing.time}ms`}
          </>
        }
      >
        {engine && post ? (
          <button
            type="submit"
            class="engine-retry-link degoog-link"
            form={RETRY_FORM_ID}
            name={RETRY_PARAM}
            value={engine}
          >
            {retryLabel}
          </button>
        ) : null}
        {engine && !post ? (
          <a class="engine-retry-link degoog-link" href={retryHref(c, query, engine)}>
            {retryLabel}
          </a>
        ) : null}
      </EngineStatRow>
    );
  });

  return renderHtml(
    <NojsAccordion
      class={ENGINE_PERFORMANCE_CLASS}
      title={String(
        t("search-templates.sidebar.engine-performance", undefined, locale),
      )}
    >
      {rows}
      {post ? (
        <PostForm
          id={RETRY_FORM_ID}
          action={nojsSearchAction(c)}
          fields={[...searchParams(query)]}
        />
      ) : null}
    </NojsAccordion>,
  );
};
