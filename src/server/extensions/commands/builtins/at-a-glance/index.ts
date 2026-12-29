import { renderGlanceBox } from "./render";
import * as cheerio from "cheerio";
import {
  type PluginContext,
  type SlotPlugin,
  TranslateFunction,
} from "../../../../types/extension";
import { type ScoredResult, SlotPanelPosition } from "../../../../../shared/search-types";
import type { SettingField } from "../../../../../shared/settings/setting-field";
import {
  asString,
  getSettings,
  isDisabled,
  type SettingValue,
} from "../../../../utils/settings/plugin-settings";
import { useCache, type AsyncTtlCache } from "../../../../utils/cache/cache";
import { looksLikeProse } from "../../../../utils/parsing/html-text";
import { stripSnippetPrefix } from "../../../../utils/parsing/snippet-date";
import { goesThroughProxy } from "../../../../utils/net/outgoing";
import { getRandomUserAgent } from "../../../../utils/net/user-agents";
import { logger } from "../../../../utils/logger";
import { fetchWithSafeRedirects } from "../../../../utils/security/safe-redirects";

const WIKIPEDIA_SETTINGS_ID = "wikipedia-slot";
const WIKIPEDIA_HOSTNAME = "wikipedia.org";

const EXTRACT_NAMESPACE = "ext:at-a-glance:extract";
const EXTRACT_TTL_MS = 60 * 60 * 1000;
let _extractCache: AsyncTtlCache<string> = useCache<string>(
  EXTRACT_NAMESPACE,
  EXTRACT_TTL_MS,
);


const _isWikipediaUrl = (url: string): boolean => {
  try {
    const host = new URL(url).hostname.toLowerCase();
    return (
      host === WIKIPEDIA_HOSTNAME || host.endsWith(`.${WIKIPEDIA_HOSTNAME}`)
    );
  } catch (err) {
    logger.debug("at-a-glance", `invalid URL "${url}"`, err);
    return false;
  }
};

const _scoreSnippet = (snippet: string, queryTerms: string[]): number => {
  if (!snippet || snippet.length < 20) return 0;
  if (!looksLikeProse(snippet)) return 0;
  const lower = snippet.toLowerCase();
  const termHits = queryTerms.filter((t) => lower.includes(t)).length;
  const densityBonus = termHits / Math.max(queryTerms.length, 1);
  const lengthScore = Math.min(snippet.length / 200, 1);
  return lengthScore * (1 + densityBonus);
};

const _pickBestResult = (
  results: ScoredResult[],
  excludeWikipedia: boolean,
  queryTerms: string[],
): ScoredResult | null => {
  const candidates = excludeWikipedia
    ? results.filter((r) => !_isWikipediaUrl(r.url))
    : results;
  if (candidates.length === 0) return null;
  return candidates.reduce((best, r) =>
    _scoreSnippet(r.snippet, queryTerms) >
      _scoreSnippet(best.snippet, queryTerms)
      ? r
      : best,
  );
};

type ExcerptMode = "strict" | "full";

const _pushExtractParagraph = (
  found: string[],
  text: string,
  perParaBudget: number,
): void => {
  found.push(
    text.length > perParaBudget ? `${text.slice(0, perParaBudget)}…` : text,
  );
};

const _finalizeExtractJoin = (found: string[], maxLength: number): string => {
  let joined = found.join("\n\n");
  if (joined.length > maxLength) {
    joined = `${joined.slice(0, maxLength)}…`;
  }
  return joined;
};

const _extractFromHtml = (
  html: string,
  queryTerms: string[],
  maxLength: number,
  maxParagraphs: number,
  excerptMode: ExcerptMode,
): string | null => {
  const sepCost = Math.max(0, maxParagraphs - 1) * 2;
  const perParaBudget = Math.max(
    1,
    Math.floor((maxLength - sepCost) / maxParagraphs),
  );

  const $ = cheerio.load(html);
  $("script, style, nav, header, footer, aside").remove();
  const root = $("article, main, [role='main']").first();
  const scope = root.length ? root : $("body");
  const found: string[] = [];

  if (excerptMode === "strict") {
    scope.find("p").each((_i, el) => {
      if (found.length >= maxParagraphs) return false;
      const text = $(el).text().replace(/\s+/g, " ").trim();
      if (text.length < 60) return;
      if (!looksLikeProse(text)) return;
      const lower = text.toLowerCase();
      if (queryTerms.some((t) => lower.includes(t))) {
        _pushExtractParagraph(found, text, perParaBudget);
      }
    });
    return found.length > 0 ? _finalizeExtractJoin(found, maxLength) : null;
  }

  let anchored = false;
  scope.find("p").each((_i, el) => {
    if (found.length >= maxParagraphs) return false;
    const text = $(el).text().replace(/\s+/g, " ").trim();
    if (text.length < 60) return;
    if (!looksLikeProse(text)) return;
    const lower = text.toLowerCase();
    if (!anchored) {
      if (queryTerms.some((t) => lower.includes(t))) {
        _pushExtractParagraph(found, text, perParaBudget);
        anchored = true;
      }
      return;
    }
    _pushExtractParagraph(found, text, perParaBudget);
  });
  return found.length > 0 ? _finalizeExtractJoin(found, maxLength) : null;
};

const _extractCacheKey = (
  url: string,
  excerptMode: ExcerptMode,
  maxLength: number,
  maxParagraphs: number,
  queryTerms: string[],
): string => {
  const termsKey = [...queryTerms].sort().join("\x1f");
  return `${url}\x1e${excerptMode}\x1e${maxLength}\x1e${maxParagraphs}\x1e${termsKey}`;
};

const EXTRACT_MAX_BYTES = 5 * 1024 * 1024;

const _readHtmlCapped = async (res: Response): Promise<string> => {
  const reader = res.body?.getReader();
  if (!reader) return "";
  const decoder = new TextDecoder();
  let html = "";
  let total = 0;
  try {
    while (total < EXTRACT_MAX_BYTES) {
      const { done, value } = await reader.read();
      if (done) break;
      if (!value) continue;
      const room = EXTRACT_MAX_BYTES - total;
      const chunk = value.byteLength > room ? value.subarray(0, room) : value;
      total += chunk.byteLength;
      html += decoder.decode(chunk, { stream: true });
    }
    if (total >= EXTRACT_MAX_BYTES) await reader.cancel().catch(() => {});
  } finally {
    reader.releaseLock?.();
  }
  return html + decoder.decode();
};

const _fetchExtract = async (
  url: string,
  queryTerms: string[],
  maxLength: number,
  maxParagraphs: number,
  excerptMode: ExcerptMode,
  timeoutMs: number,
  fetchFn: (url: string, init?: RequestInit) => Promise<Response>,
): Promise<string | null> => {
  const cacheKey = _extractCacheKey(
    url,
    excerptMode,
    maxLength,
    maxParagraphs,
    queryTerms,
  );
  const cached = await _extractCache.get(cacheKey);
  if (cached !== null) return cached;

  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    const res = await fetchWithSafeRedirects(
      fetchFn,
      url,
      {
        signal: controller.signal,
        headers: { "User-Agent": getRandomUserAgent(), Accept: "text/html" },
      },
      { viaProxy: await goesThroughProxy() },
    );
    if (!res?.ok) return null;
    const ct = res.headers.get("content-type") ?? "";
    if (!ct.includes("text/html")) return null;
    const html = await _readHtmlCapped(res);
    const extracted = _extractFromHtml(
      html,
      queryTerms,
      maxLength,
      maxParagraphs,
      excerptMode,
    );
    if (extracted) await _extractCache.set(cacheKey, extracted);
    return extracted;
  } catch (err) {
    logger.debug("at-a-glance", "extract fetch failed", err);
    return null;
  } finally {
    clearTimeout(timer);
  }
};

const FETCH_TIMEOUT_KEY = "fetchTimeoutSeconds";
const DEFAULT_FETCH_TIMEOUT_MS = 3_000;
const MAX_FETCH_TIMEOUT_SECONDS = 30;
const EXECUTE_HEADROOM_MS = 2_000;

const _fetchTimeoutMs = (stored: Record<string, SettingValue>): number => {
  const raw = parseFloat(asString(stored[FETCH_TIMEOUT_KEY]) || "3");
  return Number.isFinite(raw)
    ? Math.max(1, Math.min(raw, MAX_FETCH_TIMEOUT_SECONDS)) * 1000
    : DEFAULT_FETCH_TIMEOUT_MS;
};

const _loadSettings = async (settingsId: string) => {
  const stored = await getSettings(settingsId);
  const rawLength = parseInt(asString(stored["snippetLength"]), 10);
  const rawParagraphs = parseInt(asString(stored["paragraphs"]) || "1", 10);
  const rawMode = asString(stored["excerptMode"]).toLowerCase();
  const excerptMode: ExcerptMode = rawMode === "strict" ? "strict" : "full";

  return {
    maxLength:
      Number.isFinite(rawLength) && rawLength > 0
        ? Math.max(100, rawLength)
        : 400,
    fetchContent: asString(stored["fetchContent"]) !== "false",
    fetchTimeoutMs: _fetchTimeoutMs(stored),
    maxParagraphs: Number.isFinite(rawParagraphs)
      ? Math.max(1, Math.min(rawParagraphs, 5))
      : 1,
    excerptMode,
  };
};

const atAGlanceSlot: SlotPlugin = {
  id: "at-a-glance",
  name: "At a Glance",
  get description(): string {
    return this.t!("at-a-glance.description");
  },
  position: SlotPanelPosition.AtAGlance,
  slotPositions: [
    SlotPanelPosition.AtAGlance,
    SlotPanelPosition.AboveSidebar,
    SlotPanelPosition.BelowSidebar,
    SlotPanelPosition.BelowResults,
  ],
  waitForResults: true,
  supportsNojs: true,
  isClientExposed: false,

  t: TranslateFunction,

  init(ctx: PluginContext): void {
    _extractCache = ctx.useCache<string>(EXTRACT_NAMESPACE, EXTRACT_TTL_MS);
  },

  configure(settings: Record<string, SettingValue>): void {
    this.timeoutMs = _fetchTimeoutMs(settings) + EXECUTE_HEADROOM_MS;
  },

  trigger(): boolean {
    return true;
  },

  settingsSchema: [
    {
      key: "snippetLength",
      label: "Snippet length",
      type: "number",
      default: "400",
      placeholder: "400",
      description:
        "Maximum characters for the combined snippet (paragraphs share this budget). At least 100; otherwise uses your number, or 400 if unset or invalid.",
    },
    {
      key: "paragraphs",
      label: "Paragraphs",
      type: "select",
      options: ["1", "2", "3", "4", "5"],
      default: "1",
      description:
        "Number of paragraphs to extract from the page. More gives more context but takes more space.",
    },
    {
      key: "excerptMode",
      label: "Excerpt mode",
      type: "select",
      options: ["full", "strict"],
      default: "full",
      description:
        "Full: first paragraph must match the query, following won't need to. Strict: every paragraph must match the query.",
    },
    {
      key: "fetchContent",
      label: "Fetch page content",
      type: "toggle",
      default: "true",
      description:
        "Fetch the actual page for richer content. Disable to use search snippets only (faster).",
    },
    {
      key: FETCH_TIMEOUT_KEY,
      label: "Fetch timeout (seconds)",
      type: "number",
      default: "3",
      placeholder: "3",
      description:
        "How long to wait for the page fetch before falling back to the search snippet.",
      advanced: true,
    },
  ] as SettingField[],

  async execute(
    query: string,
    context,
  ): Promise<{ title?: string; html: string }> {
    const results = context?.results ?? [];
    if (results.length === 0) return { html: "" };

    const [settings, wikipediaDisabled] = await Promise.all([
      _loadSettings(this.settingsId ?? ""),
      isDisabled(WIKIPEDIA_SETTINGS_ID),
    ]);

    const queryTerms = query.toLowerCase().split(/\s+/).filter(Boolean);
    const best = _pickBestResult(results, !wikipediaDisabled, queryTerms);
    if (!best) return { html: "" };

    let snippet = looksLikeProse(best.snippet)
      ? stripSnippetPrefix(best.snippet)
      : "";

    if (settings.fetchContent && context?.fetch) {
      const extracted = await _fetchExtract(
        best.url,
        queryTerms,
        settings.maxLength,
        settings.maxParagraphs,
        settings.excerptMode,
        settings.fetchTimeoutMs,
        context.fetch,
      );
      if (extracted) snippet = extracted;
    }

    if (!snippet) return { html: "" };

    if (snippet.length > settings.maxLength) {
      snippet = `${snippet.slice(0, settings.maxLength)}…`;
    }

    const foundOn = this.t!(
      "at-a-glance.found-on",
      { sources_text: best.sources.join(", ") },
      context?.locale,
    );

    return {
      html: renderGlanceBox({
        snippet,
        url: best.url,
        title: best.title,
        foundOn: String(foundOn),
      }),
    };
  },
};

export const slot = atAGlanceSlot;
