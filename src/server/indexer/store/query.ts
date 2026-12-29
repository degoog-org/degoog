import type { SearchResult } from "../../../shared/search-types";
import type { IndexerAdapter, UrlRow } from "../types/adapter";
import type { IndexerConfig } from "../types/config";
import { getAdapter } from "../db/factory";
import { getIndexerConfig } from "../config/load";
import { normalizeQuery, rowToResult } from "./mapper";
import { logger } from "../../utils/logger";
import { publishedWithin, type DateRange } from "../shared/date-range";
import {
  MAX_SUBSTRING_NEEDLES,
  hasUnspacedScript,
  splitTerms,
  termHit,
  type IndexTerm,
} from "../shared/terms";

const DEEPEST_ROW = 5_000;
const DATED_DEPTH = 2_000;

interface Lookup {
  adapter: IndexerAdapter;
  engineType: string;
  queryNorm: string;
  depth: number;
  cfg: IndexerConfig;
}

const _needlesOf = (terms: IndexTerm[]): string[] =>
  [
    ...new Set(
      terms.flatMap((t) => (t.unspaced ? t.token.split(" ") : [])).filter(hasUnspacedScript),
    ),
  ].slice(0, MAX_SUBSTRING_NEEDLES);

const _matchRows = async (
  { adapter, engineType, queryNorm, depth, cfg }: Lookup,
  seen: Set<string>,
): Promise<UrlRow[]> => {
  const terms = splitTerms(queryNorm);
  const wanted = depth - seen.size;
  if (wanted <= 0 || terms.length === 0) return [];
  const listed = await adapter.queryWords(engineType, queryNorm, depth, cfg.fuzzyMinTermRatio);
  const minHits = Math.max(1, Math.ceil(terms.length * cfg.fuzzyMinTermRatio));
  const keep = (rows: UrlRow[]): UrlRow[] =>
    rows.filter((r) => {
      if (seen.has(r.url)) return false;
      seen.add(r.url);
      const text = `${r.title ?? ""} ${r.snippet ?? ""} ${r.url}`.toLowerCase();
      return terms.filter((t) => termHit(text, t)).length >= minHits;
    });
  const fresh = (rows: UrlRow[]): UrlRow[] =>
    rows.filter((r) => !seen.has(r.url) && Boolean(seen.add(r.url)));
  const matched = listed
    ? fresh(listed)
    : keep(await adapter.queryFuzzy(engineType, queryNorm, depth));
  const needles = _needlesOf(terms);
  if (listed || matched.length >= wanted || needles.length === 0) return matched;
  return [
    ...matched,
    ...keep(await adapter.querySubstring(engineType, queryNorm, needles, depth)),
  ];
};

export const queryIndex = async (
  query: string,
  engineType: string,
  limit?: number,
  page = 1,
  range: DateRange | null = null,
): Promise<SearchResult[]> => {
  const queryNorm = normalizeQuery(query);
  if (!queryNorm || range?.finerThanDays) return [];
  const cfg = await getIndexerConfig();
  const cap = limit ?? cfg.queryLimit;
  const start = (Math.max(1, page) - 1) * cap;
  if (start >= DEEPEST_ROW) return [];
  const end = start + cap;
  const depth = range ? Math.max(end, DATED_DEPTH) : end;
  const adapter = getAdapter();
  try {
    const exact = await adapter.queryExact(engineType, queryNorm, depth);
    const seen = new Set(exact.map((r) => r.url));
    const matched = cfg.fuzzyEnabled
      ? await _matchRows({ adapter, engineType, queryNorm, depth, cfg }, seen)
      : [];
    const results = [...exact, ...matched].map(rowToResult);
    return (range ? results.filter((r) => publishedWithin(r, range)) : results).slice(start, end);
  } catch (err) {
    logger.warn("indexer", `queryIndex failed for type=${engineType}`, err);
    return [];
  }
};
