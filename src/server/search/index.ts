import {
  getEngineIdByInstance,
  getEngineInput,
  getEngineMap,
} from "../extensions/engines/catalog";
import { engineQuery, selectActiveEngines, type SearchInputs } from "./engine-selection";
import { ENGINE_INPUT } from "../../shared/engines/engine-input";
import {
  isCacheable,
  readRun,
  runKey,
  saveRun,
  type RunScope,
} from "./engine-cache";
import {
  agreedPageTotal,
  makePageCounter,
  sanePage,
} from "./page-counter";
import type { CachedEngineRun } from "../utils/cache/cache";
import type { SearchEngine } from "../types/extension";
import type {
  EngineConfig,
  ImageFilter,
  SearchImage,
  SearchType,
  TimeFilter,
} from "../types/search";
import {
  DEGOOG_ENGINE_NAME,
  type EngineTiming,
  type ScoredResult,
  type SearchResponse,
  type SearchResult,
} from "../../shared/search-types";

import {
  THREAT_LEVEL,
  isRefusal,
  isSentinelBreach,
  type ThreatLevel,
} from "../utils/security/sentinel";
import { logger } from "../utils/logger";
import { safeToLog } from "../extensions/known-secrets";
import { isTimeoutError } from "../utils/net/timeout-error";
import { reportEngineRun } from "../utils/extension-support/run-observers";
import {
  boxScore,
  canSwitchProxy,
  createSearchEngineContext,
  endRunSession,
  type BoxScore,
} from "./engine-context";
import { ENGINE_TIMEOUT_REASON, getEngineBudget, getEngineTimeout } from "./engine-timeout";
import { engineHandlesChallenges } from "./engine-transport";
import { makeEngineEmitter } from "./engine-emit";
import { scoreResults } from "./scoring";
import { rewriteEngineRuns } from "./domain-rules";
import { engineRouteBase } from "../extensions/engines/engine-routes";

const NEEDS_IMAGE = "This engine searches with an image";
const NEEDS_TEXT = "This engine needs the image described as text";
const ENGINE_FAILED_REASON = "The engine failed, the server log says why";
const REQUEST_TIMEOUT_REASON = "Request timeout";

export { ENGINE_TIMEOUT_REASON } from "./engine-timeout";

const _classifyReject = (
  err: unknown,
): { status: string; httpStatus?: number; reason: string } => {
  if (isSentinelBreach(err)) {
    return {
      status: err.status,
      httpStatus: err.httpStatus,
      reason: err.message,
    };
  }
  if (isTimeoutError(err)) {
    const ownLimit = err instanceof Error && err.message === ENGINE_TIMEOUT_REASON;
    return {
      status: THREAT_LEVEL.TIMEOUT,
      reason: ownLimit ? ENGINE_TIMEOUT_REASON : REQUEST_TIMEOUT_REASON,
    };
  }
  return { status: THREAT_LEVEL.NETWORK, reason: ENGINE_FAILED_REASON };
};

const resolveEngine = (engineName: string): SearchEngine | null => {
  const engineMap = getEngineMap();
  if (engineMap[engineName]) return engineMap[engineName];
  for (const engine of Object.values(engineMap)) {
    if (engine.name === engineName) return engine;
  }
  return null;
};

const _public = ({ results, timing, pages }: CachedEngineRun): CachedEngineRun => ({
  results,
  timing,
  ...(pages !== undefined ? { pages } : {}),
});

export interface RunOptions {
  hardTimeout?: boolean;
}

const _firstPageRun = async (
  cacheId: string,
  scope: RunScope,
): Promise<CachedEngineRun | null> => {
  try {
    return await readRun(await runKey(cacheId, { ...scope, page: 1 }));
  } catch (err) {
    logger.debug("engine", "could not read the first page run for affinity", err);
    return null;
  }
};

const _keepRun = async (key: string, run: CachedEngineRun): Promise<void> => {
  if (!key) return;
  try {
    await saveRun(key, run);
  } catch (err) {
    logger.warn("engine", `cache write failed for "${run.timing.name}"`, err);
  }
};

export interface EngineRunOutcome extends CachedEngineRun {
  cached?: boolean;
  canSwitchProxy?: boolean;
}

const _afterRefusal = async (
  timing: EngineTiming,
  engineId: string | undefined,
  score: BoxScore,
  struckOut?: readonly string[],
): Promise<Pick<EngineRunOutcome, "proxyId" | "canSwitchProxy">> =>
  timing.status && isRefusal(timing.status)
    ? {
        proxyId: score.proxyId,
        canSwitchProxy: await canSwitchProxy(engineId, score, timing.status, struckOut),
      }
    : {};

const _tellObservers = (
  timing: EngineTiming,
  engineId: string | undefined,
  scope: RunScope,
  cached: boolean,
): void => {
  reportEngineRun({
    engine: timing.name,
    engineId,
    searchType: scope.type,
    page: scope.page,
    time: timing.time,
    resultCount: timing.resultCount,
    status: (timing.status as ThreatLevel | undefined) ?? THREAT_LEVEL.OK,
    errorReason: timing.errorReason,
    httpStatus: timing.httpStatus,
    cached,
    at: Date.now(),
  });
};

const _abandonedRun = (name: string, id: string | undefined, elapsed: number): CachedEngineRun => {
  logger.debug("engine", `${name} abandoned after ${elapsed}ms, caller went away`);
  return { results: [], timing: { name, id, time: elapsed, resultCount: 0 } };
};

export const searchSingleEngine = async (
  engineName: string,
  query: string,
  page: number = 1,
  timeFilter: TimeFilter = "any",
  lang?: string,
  dateFrom?: string,
  dateTo?: string,
  imageFilter?: ImageFilter,
  signal?: AbortSignal,
  searchType?: SearchType,
  opts?: {
    forceFresh?: boolean;
    image?: SearchImage;
    region?: string;
    onPartial?: (results: SearchResult[], expected?: number) => void;
    hardTimeout?: boolean;
    struckOut?: readonly string[];
  },
): Promise<EngineRunOutcome> => {
  const engine = resolveEngine(engineName);
  if (!engine) {
    return {
      results: [],
      timing: { name: engineName, id: engineName, time: 0, resultCount: 0, status: THREAT_LEVEL.BLOCKED },
    };
  }
  const p = sanePage(page);
  const t0 = performance.now();
  const engineSettingsId = getEngineIdByInstance(engine);
  const cacheId = engineSettingsId ?? engine.name;
  const takesImage = getEngineInput(engineSettingsId) === ENGINE_INPUT.IMAGE;
  const image = takesImage ? opts?.image : undefined;
  const missing = takesImage
    ? !image && NEEDS_IMAGE
    : !!opts?.image && !query.trim() && NEEDS_TEXT;
  if (missing) {
    return {
      results: [],
      timing: { name: engine.name, id: engineSettingsId, time: 0, resultCount: 0, status: THREAT_LEVEL.OK, errorReason: missing },
    };
  }
  const scope: RunScope = {
    query,
    type: searchType ?? "web",
    page: p,
    timeFilter,
    lang,
    dateFrom,
    dateTo,
    imageFilter,
    image: image?.hash,
    region: opts?.region,
  };
  const key = isCacheable(engine.name)
    ? await runKey(cacheId, scope).catch((err) => {
        logger.warn("engine", `cache key failed for "${engine.name}", running uncached`, err);
        return "";
      })
    : "";
  const cacheable = key !== "";

  if (cacheable && !opts?.forceFresh) {
    const hit = await readRun(key).catch((err) => {
      logger.warn("engine", `cache read failed for "${engine.name}", running fresh`, err);
      return null;
    });
    if (hit) {
      logger.debug(
        "engine",
        `cache hit engine="${engine.name}" results=${hit.timing.resultCount} status=${hit.timing.status ?? "ok"}`,
      );
      _tellObservers(hit.timing, engineSettingsId, scope, true);
      return {
        ..._public({ ...hit, timing: { ...hit.timing, id: engineSettingsId } }),
        ...(await _afterRefusal(hit.timing, engineSettingsId, hit, opts?.struckOut)),
        cached: true,
      };
    }
  }

  const ac = new AbortController();
  if (signal) {
    if (signal.aborted) ac.abort();
    else signal.addEventListener("abort", () => ac.abort(), { once: true });
  }
  const pageCounter = makePageCounter();
  const emitter = makeEngineEmitter(opts?.onPartial);
  const firstPage = cacheable && p > 1 ? await _firstPageRun(cacheId, scope) : null;
  const engineContext = createSearchEngineContext(engineSettingsId, {
    firstPage,
    struckOut: opts?.struckOut,
    lang,
    region: opts?.region,
    dateFrom,
    dateTo,
    imageFilter,
    image,
    signal: ac.signal,
    searchType,
    pageCounter,
    challenges: engine.challenges,
    handlesChallenges: await engineHandlesChallenges(engineSettingsId),
    engineName: engine.name,
    routeBase: engineRouteBase(engineSettingsId),
    emit: emitter.emit,
  });
  let outcome: string | undefined;
  try {
    const timeout = await getEngineTimeout(engineSettingsId);
    const { results, partial, error } = await emitter.settle(
      Promise.resolve().then(() => engine.executeSearch(query, p, timeFilter, engineContext)),
      { idleMs: timeout, budgetMs: opts?.hardTimeout ? timeout : getEngineBudget(timeout), abort: () => ac.abort() },
    );
    const elapsed = Math.round(performance.now() - t0);
    if (signal?.aborted) return _abandonedRun(engine.name, engineSettingsId, elapsed);
    outcome = THREAT_LEVEL.OK;
    if (partial) {
      logger.warn("engine", `${engine.name} stopped early after ${elapsed}ms results=${results.length}, keeping what it emitted`, await safeToLog(error));
    }
    const run: CachedEngineRun = {
      results,
      timing: {
        name: engine.name,
        id: engineSettingsId,
        time: elapsed,
        resultCount: results.length,
        status: THREAT_LEVEL.OK,
      },
      pages: pageCounter.total(),
    };
    _tellObservers(run.timing, engineSettingsId, scope, false);
    if (!partial) await _keepRun(key, { ...run, ...(await boxScore(engineContext)) });
    return run;
  } catch (err) {
    const elapsed = Math.round(performance.now() - t0);
    if (signal?.aborted) return _abandonedRun(engine.name, engineSettingsId, elapsed);
    const classified = _classifyReject(err);
    outcome = classified.status;
    logger.warn("engine", `${engine.name} failed after ${elapsed}ms status=${classified.status}`, await safeToLog(err));
    const run: CachedEngineRun = {
      results: [],
      timing: { name: engine.name, id: engineSettingsId, time: elapsed, resultCount: 0, status: classified.status, errorReason: classified.reason, httpStatus: classified.httpStatus },
    };
    _tellObservers(run.timing, engineSettingsId, scope, false);
    const score = await boxScore(engineContext);
    await _keepRun(key, { ...run, ...score });
    return { ...run, ...(await _afterRefusal(run.timing, engineSettingsId, score, opts?.struckOut)) };
  } finally {
    void endRunSession(engineContext, outcome);
  }
};

export const search = async (
  query: string,
  config: EngineConfig,
  type: SearchType = "web",
  page: number = 1,
  timeFilter: TimeFilter = "any",
  lang?: string,
  dateFrom?: string,
  dateTo?: string,
  imageFilter?: ImageFilter,
  inputs: SearchInputs = {},
  region = "",
  runOpts: RunOptions = {},
): Promise<SearchResponse & { indexBasis: ScoredResult[] }> => {
  const start = performance.now();
  const p = sanePage(page);

  const rawActiveEngines = await selectActiveEngines(type, config, imageFilter, inputs);

  if (rawActiveEngines.length === 0) {
    return {
      results: [],
      query,
      totalTime: 0,
      type,
      engineTimings: [],
      relatedSearches: [],
      indexBasis: [],
    };
  }

  const runs = await Promise.all(
    rawActiveEngines.map(({ id, input }) =>
      searchSingleEngine(
        id,
        engineQuery(input, query, inputs),
        p,
        timeFilter,
        lang,
        dateFrom,
        dateTo,
        imageFilter,
        undefined,
        type,
        { image: inputs.image, region, hardTimeout: runOpts.hardTimeout },
      ),
    ),
  );

  const allResults = await rewriteEngineRuns(
    runs.map((run, i) => ({
      results: run.results,
      multiplier: rawActiveEngines[i].score,
      name: run.timing.name,
      visual: rawActiveEngines[i].input === ENGINE_INPUT.IMAGE,
    })),
  );
  const engineTimings: EngineTiming[] = runs.map((run) => run.timing);

  const scored = scoreResults(allResults);
  const indexBasis = scoreResults(
    allResults.filter((e) => e.name !== DEGOOG_ENGINE_NAME),
  );
  const totalTime = Math.round(performance.now() - start);

  return {
    results: scored,
    query,
    totalTime,
    type,
    engineTimings,
    relatedSearches: [],
    totalPages: agreedPageTotal(runs.map((run) => run.pages)),
    indexBasis,
  };
};
