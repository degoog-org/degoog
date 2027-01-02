import { compareScored, type ScoredResult } from "../../../shared/search-types";
import { asBoolean } from "../settings/plugin-settings";
import { getInstanceSettings } from "../settings/server-settings";
import { readDomainLists } from "./domain-lists";
import { INVALIDATE_SCOPE, onInvalidate } from "../cache/cache-valkey";
import { isUboFilterLine, uboLineToDomain } from "./ubo-filter";
import { logger } from "../logger";
import {
  applyRedirect,
  checkRedirectRule,
  parseRedirectList,
  type CompiledRedirect,
} from "../../../shared/redirects/redirect-rules";
import { normalizeHostname } from "../../../shared/redirects/redirect-match";
import { splitScoreLine } from "../../../shared/settings/score-line";

interface BlockPatterns {
  exact: Set<string>;
  regex: RegExp[];
}

interface ScoreEntry {
  pattern: string | RegExp;
  score: number;
}

interface ParsedLists {
  block: BlockPatterns;
  replace: CompiledRedirect[];
  score: ScoreEntry[];
}

let _parsed: ParsedLists | null = null;

onInvalidate((payload) => {
  if (payload.scope !== INVALIDATE_SCOPE.SERVER_SETTINGS) return;
  _parsed = null;
});

const _matchesDomain = (hostname: string, pattern: string | RegExp): boolean =>
  typeof pattern === "string"
    ? hostname === pattern || hostname.endsWith(`.${pattern}`)
    : pattern.test(hostname);

const _isRegexPattern = (line: string): boolean =>
  line.length > 2 && line.startsWith("/") && line.endsWith("/");

/**everything is resolved once at parse time*/
const _parseBlockList = (raw: string): BlockPatterns => {
  const exact = new Set<string>();
  const regex: RegExp[] = [];

  for (const line of raw.split("\n")) {
    const trimmed = line.trim();
    if (trimmed.length === 0) continue;

    if (isUboFilterLine(trimmed)) {
      const domain = uboLineToDomain(trimmed);
      if (domain) exact.add(domain);
      continue;
    }

    if (_isRegexPattern(trimmed)) {
      try {
        regex.push(new RegExp(trimmed.slice(1, -1)));
      } catch (err) {
        logger.debug("domain-filter", `invalid block regex "${trimmed}"`, err);
      }
      continue;
    }

    exact.add(trimmed.toLowerCase());
  }

  return { exact, regex };
};

const _matchesBlock = (hostname: string, patterns: BlockPatterns): boolean => {
  let candidate = hostname;
  for (;;) {
    if (patterns.exact.has(candidate)) return true;
    const dot = candidate.indexOf(".");
    if (dot === -1) break;
    candidate = candidate.slice(dot + 1);
  }
  return patterns.regex.some((re) => re.test(hostname));
};

const _parseReplaceList = (raw: string): CompiledRedirect[] => {
  const parsed = parseRedirectList(raw);
  if (parsed.unreadable.length > 0) {
    logger.warn("domain-filter", `skipped unreadable redirect lines=${parsed.unreadable.length}`);
  }
  const compiled: CompiledRedirect[] = [];
  parsed.rules.forEach((rule, index) => {
    const check = checkRedirectRule(rule);
    if (check.ok) compiled.push(check.compiled);
    else logger.warn("domain-filter", `skipped redirect rule=${index + 1} problem=${check.problem}`);
  });
  return compiled;
};

const _compileScorePattern = (pattern: string): string | RegExp | null => {
  if (pattern.length < 2 || !(pattern.startsWith("/") && pattern.endsWith("/"))) {
    return normalizeHostname(pattern);
  }
  try {
    return new RegExp(pattern.slice(1, -1));
  } catch (err) {
    logger.debug("domain-filter", `invalid score regex "${pattern}"`, err);
    return null;
  }
};

const _parseScoreList = (raw: string): ScoreEntry[] =>
  raw
    .split("\n")
    .map((line) => line.trim())
    .filter((line) => line.includes("|"))
    .map((line) => {
      const [pattern, scoreRaw] = splitScoreLine(line);
      const score = Number(scoreRaw);
      return { pattern: pattern ? _compileScorePattern(pattern) : null, score };
    })
    .filter(
      (entry): entry is ScoreEntry =>
        entry.pattern !== null && Number.isFinite(entry.score),
    );

const getParsed = async (): Promise<ParsedLists> => {
  if (_parsed) return _parsed;
  const lists = await readDomainLists();
  _parsed = {
    block: _parseBlockList(lists.domainBlockList),
    replace: _parseReplaceList(lists.domainReplaceList),
    score: _parseScoreList(lists.domainScoreList),
  };
  return _parsed;
};

export const filterBlockedDomains = async <T extends { url: string }>(
  results: T[],
): Promise<T[]> => {
  const settings = await getInstanceSettings();
  if (!asBoolean(settings.domainBlockEnabled)) return results;

  const patterns = (await getParsed()).block;
  if (patterns.exact.size === 0 && patterns.regex.length === 0) return results;

  return results.filter((result) => {
    try {
      const hostname = new URL(result.url).hostname;
      return !_matchesBlock(hostname, patterns);
    } catch (err) {
      logger.debug("domain-filter", `invalid result URL "${result.url}"`, err);
      return true;
    }
  });
};

export const applyDomainReplacements = async <T extends { url: string }>(
  results: T[],
): Promise<T[]> => {
  const settings = await getInstanceSettings();
  if (!asBoolean(settings.domainReplaceEnabled)) return results;

  const rules = (await getParsed()).replace;
  if (rules.length === 0) return results;

  return results.map((result) => {
    const hit = applyRedirect(result.url, rules);
    return hit ? { ...result, url: hit.url } : result;
  });
};

export const applyDomainScores = async (
  results: ScoredResult[],
): Promise<ScoredResult[]> => {
  const settings = await getInstanceSettings();
  if (!asBoolean(settings.domainScoreEnabled)) return results;

  const entries = (await getParsed()).score;
  if (entries.length === 0) return results;

  const adjusted = results.map((result) => {
    try {
      const hostname = new URL(result.url).hostname;
      const boost = entries
        .filter((entry) => _matchesDomain(hostname, entry.pattern))
        .reduce((sum, entry) => sum + entry.score, 0);
      if (boost === 0) return result;
      return { ...result, score: result.score + boost };
    } catch (err) {
      logger.debug("domain-filter", `domain score skipped for "${result.url}"`, err);
      return result;
    }
  });

  return adjusted.sort(compareScored);
};
