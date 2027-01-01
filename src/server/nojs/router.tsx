import { renderHtml } from "../../shared/ui/tribute/html";
import { ResultsMeta } from "./results-meta";
import { RateLimitedPage } from "./rate-limited-page";
import { Hono, type Context } from "hono";
import {
  matchBangCommand,
  type BangMatch,
} from "../extensions/commands/registry";
import { clampCommandPage } from "../extensions/commands/command-page";
import {
  getDefaultEngineBangConfig,
  getDefaultEngineConfig,
} from "../extensions/engines/catalog";
import { getPageView } from "../extensions/themes/page-view";
import { planEngineBang } from "../search/engine-bang";
import { build404 } from "../routes/pages/pages";
import { handleRetry, handleSearch } from "../search/handlers";
import type { RunOptions } from "../search";
import { handleTabSearch } from "../search/tab-search";
import { sanePage } from "../search/page-counter";
import {
  type EngineTiming,
  isEngineTabId,
  isImageSearchType,
  resolveBuiltinSearchType,
  type ScoredResult,
  stripTabTypePrefix,
} from "../../shared/search-types";
import type { SearchParams, SearchType, TimeFilter } from "../types/search";
import { normalizeRegion, REGION_PARAM } from "../../shared/region";
import { logger } from "../utils/logger";
import { hasPinged, strike } from "../utils/security/link-token";
import { getClientIp } from "../utils/net/request";
import { placeHeaderSlots } from "../render/header-slots";
import { showHomeCards } from "../render/home-cards";
import { placeHomeSlots } from "../render/home-slots";
import { pageVisitor } from "../render/page-slots";
import { gandalfAtTheGate } from "../routes/settings/settings-auth";
import { applyRateLimit } from "../utils/security/rate-limit";
import { isValidQuery } from "../search/valid-query";
import { addClassWhereClass, fillById } from "./dom";
import { nojsDailyLogo, renderNojsDailyLogo, renderNojsDailyLogoCredit } from "./daily-logo";
import { nojsHome, RETRY_PARAM, type NojsQuery } from "./links";
import { buildNojsDocument, getNojsTranslator, loadNojsPartial, loadNojsShell } from "./render";
import { renderNojsCommand } from "./commands/commands";
import {
  buildNojsResultsPage,
  renderNojsFooter,
  renderNojsHomeSearch,
  renderNojsPagination,
  renderNojsResults,
  renderNojsResultsHeader,
  renderNojsTabRow,
} from "./page-parts";
import { isNojsCssCheckOn, isNojsEnabled } from "./settings";
import { renderNojsKnowledgePanels, renderNojsSidebar } from "./sidebar/sidebar";
import { renderNojsSlots } from "./slots";
import { WEB_TAB_ID, nojsTabType } from "./tabs";

const router = new Hono();

const VIDEO_SEARCH_TYPE = "videos";
const HOME_BODY_CLASS = "nojs nojs-home";
const NOJS_PAGE_TOTAL = 10;
const NOJS_RUN: RunOptions = { hardTimeout: true };

interface NojsOutcome {
  results: ScoredResult[];
  totalPages: number | undefined;
  totalTime: number;
  engineTimings: EngineTiming[];
  canRetry: boolean;
}

const _notFound = async (c: Context): Promise<Response> =>
  c.html(await build404(await getPageView(c)), 404);

const _disabled = async (c: Context): Promise<Response | null> =>
  (await isNojsEnabled()) ? null : _notFound(c);

const _rateLimited = async (c: Context): Promise<Response | null> => {
  const limited = await applyRateLimit(c);
  if (!limited) return null;
  const retryAfter = limited.headers.get("Retry-After");
  const { locale, theme } = await getPageView(c);
  const t = await getNojsTranslator(theme);
  const message = String(t("nojs.rate-limited", undefined, locale));
  return c.html(
    `<!doctype html>${renderHtml(<RateLimitedPage message={message} />)}`,
    429,
    retryAfter ? { "Retry-After": retryAfter } : undefined,
  );
};

const _toQuery = (field: (name: string) => string): NojsQuery => ({
  q: field("q"),
  type: field("type"),
  page: sanePage(field("page")),
  time: field("time") || "any",
  lang: field("lang"),
  region: normalizeRegion(field(REGION_PARAM)),
  dateFrom: field("dateFrom"),
  dateTo: field("dateTo"),
});

const _readQuery = async (
  c: Context,
): Promise<{ query: NojsQuery; retry: string }> => {
  if (c.req.method !== "POST") {
    return {
      query: _toQuery((name) => c.req.query(name) ?? ""),
      retry: c.req.query(RETRY_PARAM) ?? "",
    };
  }
  let form: FormData;
  try {
    form = await c.req.formData();
  } catch (err) {
    logger.debug("nojs", "invalid form data", err);
    form = new FormData();
  }
  const field = (name: string): string => {
    const value = form.get(name);
    return typeof value === "string" ? value : "";
  };
  return { query: _toQuery(field), retry: field(RETRY_PARAM) };
};

const _searchParams = (
  text: string,
  query: NojsQuery,
  searchType: string,
  engines: Record<string, boolean>,
): SearchParams => ({
  query: text,
  engines,
  searchType: searchType as SearchType,
  page: query.page ?? 1,
  timeFilter: (query.time || "any") as TimeFilter,
  lang: query.lang ?? "",
  region: query.region ?? "",
  dateFrom: query.dateFrom ?? "",
  dateTo: query.dateTo ?? "",
  imageFilter: undefined,
});

const _outcome = (
  r: { results: ScoredResult[]; totalPages?: number; totalTime: number; engineTimings?: EngineTiming[] },
  canRetry: boolean,
): NojsOutcome => ({
  results: r.results,
  totalPages: r.totalPages,
  totalTime: r.totalTime,
  engineTimings: r.engineTimings ?? [],
  canRetry,
});

const _runSearch = async (
  c: Context,
  query: NojsQuery,
  bang: BangMatch | null,
  retry: string,
): Promise<NojsOutcome | null> => {
  if (bang?.type === "engine") {
    const plan = await planEngineBang(
      bang.engineId,
      getDefaultEngineBangConfig(),
      query.type || undefined,
    );
    if (!plan) return _outcome({ results: [], totalTime: 0 }, false);
    const response = await handleSearch(
      _searchParams(
        bang.query,
        query,
        resolveBuiltinSearchType(plan.searchType) || WEB_TAB_ID,
        plan.engines,
      ),
      NOJS_RUN,
    );
    return _outcome(response, false);
  }

  const tabId = stripTabTypePrefix(query.type ?? "");

  if (tabId && tabId !== WEB_TAB_ID && !isEngineTabId(tabId)) {
    const { query: _text, searchType: _type, ...request } = _searchParams(
      query.q,
      query,
      WEB_TAB_ID,
      getDefaultEngineConfig(),
    );
    const tabResult = await handleTabSearch(
      {
        ...request,
        tabId,
        query: query.q,
        clientIp: getClientIp(c),
        authenticated: await gandalfAtTheGate(c),
      },
      NOJS_RUN,
    );
    return tabResult && _outcome(tabResult, false);
  }

  const searchType = resolveBuiltinSearchType(tabId) || WEB_TAB_ID;
  const params = _searchParams(
    query.q,
    query,
    searchType,
    getDefaultEngineConfig(),
  );

  if (retry) {
    const retried = await handleRetry({ ...params, engineName: retry }, NOJS_RUN);
    return _outcome(retried, true);
  }

  return _outcome(await handleSearch(params, NOJS_RUN), true);
};

router.get("/nojs", async (c) => {
  const denied = await _disabled(c);
  if (denied) return denied;

  const view = await getPageView(c);
  const { locale, theme } = view;
  const t = await getNojsTranslator(theme);
  const shell = await loadNojsShell("index", theme);
  if (!shell) return _notFound(c);

  let content = await fillById(
    shell,
    "header",
    (await loadNojsPartial("home-header", t, view)) ?? "",
  );
  const dailyLogo = await nojsDailyLogo(locale);
  content = await fillById(
    content,
    "home-logo",
    dailyLogo
      ? await renderNojsDailyLogo(c, dailyLogo)
      : await addClassWhereClass(
          (await loadNojsPartial("logo", t, view)) ?? "",
          "logo-letter",
          "nojs-logo-letter",
        ),
  );
  content = await fillById(
    content,
    "home-search",
    await renderNojsHomeSearch(c, t, view),
  );
  const credit = dailyLogo ? renderNojsDailyLogoCredit(dailyLogo, t, locale) : "";
  content = await fillById(content, "home-footer", `${await renderNojsFooter(t, view)}${credit}`);

  const visitor = {
    ...pageVisitor(c, locale, await gandalfAtTheGate(c)),
    nojs: true,
  };
  const withCards = await placeHomeSlots(content, visitor);
  const html = await buildNojsDocument(
    await placeHeaderSlots(withCards, visitor),
    view,
    HOME_BODY_CLASS,
  );
  if (!html) return _notFound(c);
  return c.html(withCards === content ? html : showHomeCards(html));
});

router.on(["GET", "POST"], "/nojs/search", async (c) => {
  const denied = await _disabled(c);
  if (denied) return denied;

  const limited = await _rateLimited(c);
  if (limited) return limited;

  const { query, retry } = await _readQuery(c);
  if (!isValidQuery(query.q)) return c.redirect(nojsHome(c), 302);

  const ip = getClientIp(c);
  if (ip && (await isNojsCssCheckOn()) && !hasPinged(ip)) {
    await strike(ip);
  }
  const authenticated = await gandalfAtTheGate(c);

  const view = await getPageView(c);
  const { locale, theme } = view;
  const t = await getNojsTranslator(theme);

  const withHeader = (page: string): Promise<string> =>
    placeHeaderSlots(page, {
      ...pageVisitor(c, locale, authenticated),
      nojs: true,
    });

  const bang = matchBangCommand(query.q);
  if (bang?.type === "command") {
    const commandPageNumber = clampCommandPage(query.page);
    const command = await renderNojsCommand(
      bang,
      ip,
      locale,
      t,
      commandPageNumber,
      authenticated,
    );
    const commandPage = await buildNojsResultsPage(
      {
        header: await renderNojsResultsHeader(c, query, t, view),
        tabs: "",
        meta: command.meta ?? "",
        list: command.html,
        pagination: await renderNojsPagination(
          c,
          query,
          commandPageNumber,
          command.totalPages,
          t,
          view,
        ),
        sidebar: "",
        slots: {},
        mediaMode: false,
        footer: await renderNojsFooter(t, view),
      },
      view,
    );
    if (!commandPage) return _notFound(c);
    return c.html(await withHeader(commandPage));
  }
  if (bang?.type === "engine" && !bang.query.trim()) {
    return c.redirect(nojsHome(c), 302);
  }

  const outcome = await _runSearch(c, query, bang, retry);
  if (!outcome) return _notFound(c);

  const tabId = stripTabTypePrefix(query.type || WEB_TAB_ID);
  const currentType = nojsTabType(tabId);
  const isImages = isImageSearchType(tabId);
  const isVideos = resolveBuiltinSearchType(tabId) === VIDEO_SEARCH_TYPE;

  const metaText =
    outcome.results.length === 0
      ? t("nojs.no-results", undefined, locale)
      : t(
          "nojs.results-meta",
          { count: String(outcome.results.length), time: String(outcome.totalTime) },
          locale,
        );
  const meta = renderHtml(<ResultsMeta text={String(metaText)} />);

  const pageTotal =
    outcome.results.length === 0 ? 1 : (outcome.totalPages ?? NOJS_PAGE_TOTAL);

  const slots = await renderNojsSlots(
    query.q.trim(),
    ip,
    outcome.results,
    locale,
    resolveBuiltinSearchType(tabId) || WEB_TAB_ID,
    authenticated,
  );

  const html = await buildNojsResultsPage(
    {
      header: await renderNojsResultsHeader(c, query, t, view),
      tabs: await renderNojsTabRow(c, query, currentType, t, view),
      meta,
      list: await renderNojsResults(
        outcome.results,
        isImages,
        isVideos,
        t,
        view,
      ),
      pagination: await renderNojsPagination(
        c,
        query,
        query.page ?? 1,
        pageTotal,
        t,
        view,
      ),
      sidebar:
        renderNojsKnowledgePanels(slots.knowledgePanels, locale, t) +
        (await renderNojsSidebar(
          c,
          query,
          outcome.engineTimings,
          outcome.canRetry,
          locale,
          t,
        )),
      slots: slots.byContainer,
      mediaMode: isImages,
      footer: await renderNojsFooter(t, view),
    },
    view,
  );
  if (!html) return _notFound(c);
  return c.html(await withHeader(html));
});

export default router;
