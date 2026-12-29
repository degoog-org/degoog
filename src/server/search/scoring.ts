import {
  compareScored,
  DEGOOG_ENGINE_NAME,
  type ScoredResult,
  type SearchResult,
} from "../../shared/search-types";
import {
  decodeEntities,
  stripHtml,
  stripCssBlocks,
  startsWithDoctype,
} from "../utils/parsing/html-text";
import { snippetDate, isPublishDate } from "../utils/parsing/snippet-date";
import { cleanUrl, normalizeUrl, urlIsGif } from "./url-normalize";

const AGREEMENT_BONUS = 5;

const _cleanText = (raw: string, source: string): string =>
  decodeEntities(
    source === DEGOOG_ENGINE_NAME ? raw : stripCssBlocks(stripHtml(raw)),
  );

const _readSnippet = (
  raw: string,
  source: string,
  given?: string,
): { text: string; publishedAt?: string } => {
  const cleaned = _cleanText(raw, source);
  const text =
    startsWithDoctype(raw) || startsWithDoctype(cleaned) ? "" : cleaned;
  if (given && isPublishDate(given)) return { text, publishedAt: given };
  const dated = snippetDate(text);
  return dated
    ? { text: dated.rest, publishedAt: dated.iso }
    : { text };
};

const _mergeIntoMap = (
  urlMap: Map<string, ScoredResult>,
  results: SearchResult[],
  multiplier = 1,
  visual = false,
): void => {
  const listed = new Set<string>();
  for (let i = 0; i < results.length; i++) {
    const r = results[i];
    const normalized = normalizeUrl(r.url);
    const insecure = normalized.startsWith("http://");
    const positionScore = Math.max(10 - i, 1) * multiplier;

    if (urlMap.has(normalized)) {
      const existing = urlMap.get(normalized)!;
      if (!listed.has(normalized)) existing.score += positionScore + AGREEMENT_BONUS;
      if (!existing.sources.includes(r.source)) existing.sources.push(r.source);
      const incoming = _readSnippet(r.snippet, r.source, r.publishedAt);
      if (incoming.text.length > existing.snippet.length) {
        existing.snippet = incoming.text;
      }
      if (!existing.publishedAt && incoming.publishedAt) {
        existing.publishedAt = incoming.publishedAt;
      }
      if (r.thumbnail && !existing.thumbnail) {
        existing.thumbnail = r.thumbnail;
      }
      if (
        r.imageUrl &&
        (!existing.imageUrl || (!existing.isGif && urlIsGif(r.imageUrl)))
      ) {
        existing.imageUrl = r.imageUrl;
        existing.isGif = urlIsGif(r.imageUrl);
      }
      if (insecure) existing.insecure = true;
      if (visual) existing.visual = true;
    } else {
      const fresh = _readSnippet(r.snippet, r.source, r.publishedAt);
      urlMap.set(normalized, {
        ...r,
        title: _cleanText(r.title, r.source),
        snippet: fresh.text,
        publishedAt: fresh.publishedAt,
        url: cleanUrl(r.url),
        score: positionScore,
        sources: [r.source],
        insecure,
        isGif: urlIsGif(r.imageUrl),
        ...(visual ? { visual: true } : {}),
      });
    }
    listed.add(normalized);
  }
};

const _sortedFromMap = (urlMap: Map<string, ScoredResult>): ScoredResult[] => {
  const scored = Array.from(urlMap.values());
  scored.sort(compareScored);
  return scored;
};

export const scoreResults = (
  allResults: { results: SearchResult[]; multiplier?: number; visual?: boolean }[],
): ScoredResult[] => {
  const urlMap = new Map<string, ScoredResult>();
  for (const { results, multiplier, visual } of allResults) {
    _mergeIntoMap(urlMap, results, multiplier ?? 1, visual);
  }
  return _sortedFromMap(urlMap);
};
