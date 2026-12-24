import {
  DEFAULT_SEARCH_TYPE,
  DEGOOG_ENGINE_NAME,
  type ScoredResult,
} from "../../shared/search-types";
import { hasUnspacedScript } from "../indexer/shared/terms";

const MIN_WORDS = 3;
const MAX_WORDS = 10;
const KEY_WORD_LENGTH = 4;
const MIN_STEM = 3;
const STEM_SHARE = 0.7;
const MIN_PAGE_RESULTS = 5;
const ANCHOR_SHARE = 0.8;
const MISSING_SHARE = 0.2;
const ONE_WORD_SHARE = 0.5;
const NO_WORD_SHARE = 0.9;
const TOPIC_SHARE = 0.7;
const TOPIC_PREFIX = 5;
const MIN_SNIPPET_CHARS = 40;
const MIN_MISSING_WORDS = 2;
const MIN_ENGLISH_MARKERS = 2;
const MAX_TITLE_CHARS = 300;
const MAX_URL_CHARS = 300;
const MAX_SNIPPET_CHARS = 1000;

const QUERY_OPERATORS = /["“”„«»|*()]|(?:^|\s)-\S|(?:^|\s)[a-zA-Z]+:\S|\s(?:AND|OR|NOT)\s/;
const HAS_DIGIT = /\p{N}/u;

const FILLER_WORDS = new Set(
  (
    "a about after all an and any are as at be been before best between buy by can cheap could did do does for " +
    "free from get good had has have he her his how i if in into is it its me more most my near need new no not " +
    "of off on online or our out over she should so some than that the their them then there these they this to " +
    "top under up us use using versus vs was we were what when where which while who why will with without would " +
    "you your"
  ).split(" "),
);

const ENGLISH_MARKERS = ["the", "and", "to", "for", "with", "your", "how", "you", "from", "this"].map(
  (word) => ` ${word} `,
);

interface QueryWord {
  probe: string;
  stem: string;
  key: boolean;
}

interface Judged {
  result: ScoredResult;
  title: string;
  voters: string[];
  hits: Set<number>;
  english: boolean;
}

export interface JunkScope {
  query: string;
  type: string;
  hasImage: boolean;
}

const _fold = (text: string): string =>
  ` ${text
    .normalize("NFKD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()} `;

const _probe = (word: string): string => {
  const base =
    word.length >= KEY_WORD_LENGTH && word.endsWith("s") ? word.slice(0, -1) : word;
  if (base.length < MIN_STEM) return ` ${base} `;
  const stem = base.replace(/(?:ing|ie|y|e)$/, "");
  if (stem.length < MIN_STEM) return ` ${base}`;
  if (stem.length <= KEY_WORD_LENGTH) return ` ${stem}`;
  return stem.slice(0, Math.max(KEY_WORD_LENGTH, Math.ceil(word.length * STEM_SHARE)));
};

const _queryWords = (query: string): QueryWord[] => {
  if (QUERY_OPERATORS.test(query) || hasUnspacedScript(query)) return [];
  const words: QueryWord[] = [];
  for (const word of _fold(query).trim().split(" ")) {
    if (word.length < 2 || FILLER_WORDS.has(word)) continue;
    const probe = _probe(word);
    const stem = probe.trim();
    if (words.some((w) => w.stem.startsWith(stem) || stem.startsWith(w.stem))) continue;
    if (words.length === MAX_WORDS) return [];
    words.push({
      probe,
      stem,
      key: word.length >= KEY_WORD_LENGTH && !HAS_DIGIT.test(word),
    });
  }
  return words.length >= MIN_WORDS ? words : [];
};

const _fillers = (query: string): string[] => {
  const words = new Set(_fold(query).trim().split(" "));
  return [...FILLER_WORDS].filter((word) => words.has(word));
};

const _voters = (result: ScoredResult): string[] =>
  result.sources.filter((source) => source !== DEGOOG_ENGINE_NAME);

const _judge = (result: ScoredResult, words: QueryWord[]): Judged => {
  const title = _fold(result.title.slice(0, MAX_TITLE_CHARS));
  const text = title + _fold(
    [
      result.snippet.slice(0, MAX_SNIPPET_CHARS),
      result.url.slice(0, MAX_URL_CHARS),
    ].join(" "),
  );
  return {
    result,
    title,
    voters: _voters(result),
    hits: new Set(words.flatMap(({ probe }, i) => (text.includes(probe) ? [i] : []))),
    english:
      ENGLISH_MARKERS.filter((marker) => text.includes(marker)).length >= MIN_ENGLISH_MARKERS,
  };
};

const _pagesByEngine = (judged: Judged[]): Judged[][] => {
  const pages = new Map<string, Judged[]>();
  for (const entry of judged) {
    for (const voter of entry.voters) {
      const page = pages.get(voter);
      if (page) page.push(entry);
      else pages.set(voter, [entry]);
    }
  }
  return [...pages.values()].filter((page) => page.length >= MIN_PAGE_RESULTS);
};

const _share = (page: Judged[], test: (entry: Judged) => boolean): number =>
  page.length === 0 ? 0 : page.filter(test).length / page.length;

const _hasWord = (word: number) => (entry: Judged): boolean => entry.hits.has(word);

const _matchesOneWord = (page: Judged[], words: QueryWord[]): boolean =>
  words.some((_, i) => _share(page, _hasWord(i)) >= ANCHOR_SHARE) &&
  _share(page, ({ hits }) => hits.size <= 1) >= ONE_WORD_SHARE;

const _matchesOnlyFiller = (page: Judged[], fillers: string[]): boolean =>
  _share(page, ({ hits }) => hits.size === 0) >= NO_WORD_SHARE &&
  fillers.some((word) => _share(page, ({ title }) => title.includes(` ${word} `)) >= ANCHOR_SHARE);

const _sharesOtherTopic = (page: Judged[], words: QueryWord[]): boolean => {
  const counts = new Map<string, number>();
  for (const { title } of page) {
    const topics = title
      .trim()
      .split(" ")
      .filter(
        (word) =>
          word.length >= MIN_STEM &&
          !FILLER_WORDS.has(word) &&
          !words.some(({ probe }) => ` ${word} `.includes(probe)),
      )
      .map((word) => word.slice(0, TOPIC_PREFIX));
    for (const topic of new Set(topics)) counts.set(topic, (counts.get(topic) ?? 0) + 1);
  }
  return [...counts.values()].some((count) => count / page.length >= TOPIC_SHARE);
};

const _hasText = (page: Judged[]): boolean =>
  _share(page, ({ result }) => result.snippet.trim().length >= MIN_SNIPPET_CHARS) >= 0.5;

const _answersInEnglishOnly = (page: Judged[], others: Judged[], missing: number[]): boolean => {
  const onTopic = others.filter(({ hits }) => missing.some((i) => hits.has(i)));
  return (
    onTopic.length > 0 &&
    _share(onTopic, ({ english }) => english) < 0.5 &&
    _share(page, ({ english }) => english) >= 0.5
  );
};

const _missingWords = (
  page: Judged[],
  others: Judged[][],
  words: QueryWord[],
  fillers: string[],
): number[] => {
  if (!_hasText(page)) return [];
  if (!_matchesOneWord(page, words) && !_matchesOnlyFiller(page, fillers)) return [];
  const missing = words.flatMap(({ key }, i) =>
    key &&
    _share(page, _hasWord(i)) <= MISSING_SHARE &&
    others.some((other) => _share(other, _hasWord(i)) > MISSING_SHARE)
      ? [i]
      : [],
  );
  const enough =
    missing.length >= MIN_MISSING_WORDS &&
    missing.length * 2 >= words.filter(({ key }) => key).length;
  if (!enough || _sharesOtherTopic(page, words)) return [];
  return _answersInEnglishOnly(page, others.flat(), missing) ? [] : missing;
};

const _withoutJunk = ({ junk: _junk, ...result }: ScoredResult): ScoredResult => result;

export const clearJunk = (results: ScoredResult[]): ScoredResult[] =>
  results.map((result) => ("junk" in result ? _withoutJunk(result) : result));

export const markLikelyJunk = (merged: ScoredResult[], scope: JunkScope): ScoredResult[] => {
  const results = clearJunk(merged);
  if (scope.type !== DEFAULT_SEARCH_TYPE || scope.hasImage) return results;
  if (results.length < MIN_PAGE_RESULTS) return results;
  const words = _queryWords(scope.query);
  if (words.length === 0) return results;

  const fillers = _fillers(scope.query);
  const judged = results.map((result) => _judge(result, words));
  const pages = _pagesByEngine(judged);
  const junk = new Set<ScoredResult>();
  for (const page of pages) {
    const missing = _missingWords(page, pages.filter((other) => other !== page), words, fillers);
    if (missing.length === 0) continue;
    for (const { result, voters, hits } of page) {
      const offTopic = !missing.some((i) => hits.has(i)) && hits.size * 2 <= words.length;
      if (voters.length === 1 && offTopic) junk.add(result);
    }
  }
  return junk.size === 0
    ? results
    : results.map((result) => (junk.has(result) ? { ...result, junk: true } : result));
};
