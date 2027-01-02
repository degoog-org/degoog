import { splitWords } from "./split";

export interface PageText {
  id: number;
  title: string;
  snippet: string;
  url: string;
}

export interface PageWords {
  counts: Map<string, number>;
  title: Set<string>;
  length: number;
}

export interface WordEntry {
  word: string;
  page: number;
  score: number;
}

export const EVERY_PAGE = "";
export const TYPICAL_LENGTH = 45;
export const TOP_IMPACT = 1.9;

const TITLE_WEIGHT = 3;
const URL_WEIGHT = 2;
const SNIPPET_WEIGHT = 1;
const SATURATION = 0.9;
const LENGTH_PULL = 0.4;
const SCORE_STEPS = 134;
const MAX_SCORE = 255;

export const pageWords = (page: Omit<PageText, "id">): PageWords => {
  const counts = new Map<string, number>();
  let length = 0;
  const add = (words: string[], weight: number): void => {
    for (const word of words) {
      counts.set(word, (counts.get(word) ?? 0) + weight);
      length++;
    }
  };
  const title = splitWords(page.title ?? "");
  add(title, TITLE_WEIGHT);
  add(splitWords((page.url ?? "").replace(/^https?:\/\/(www\.)?/, "")), URL_WEIGHT);
  add(splitWords(page.snippet ?? ""), SNIPPET_WEIGHT);
  return { counts, title: new Set(title), length };
};

export const impact = (count: number, length: number, typical: number): number =>
  (count * (SATURATION + 1)) /
  (count + SATURATION * (1 - LENGTH_PULL + (LENGTH_PULL * length) / typical));

export const packedScore = (count: number, length: number, typical: number): number =>
  Math.min(MAX_SCORE, Math.max(1, Math.round(impact(count, length, typical) * SCORE_STEPS)));

export const unpackedScore = (score: number): number => score / SCORE_STEPS;

export const entriesOf = (
  page: PageText,
  typical: number,
  before?: Omit<PageText, "id">,
): WordEntry[] => {
  const { counts, length } = pageWords(page);
  const known = before ? pageWords(before).counts : null;
  const out: WordEntry[] = known
    ? []
    : [{ word: EVERY_PAGE, page: page.id, score: 1 }];
  for (const [word, count] of counts) {
    if (known?.has(word)) continue;
    out.push({ word, page: page.id, score: packedScore(count, length, typical) });
  }
  return out;
};
