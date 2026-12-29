import { foldText } from "../shared/terms";

const UNSPACED =
  "\\p{scx=Han}\\p{scx=Hiragana}\\p{scx=Katakana}\\p{scx=Hangul}\\p{scx=Thai}\\p{scx=Lao}\\p{scx=Khmer}\\p{scx=Myanmar}";
const RUNS = new RegExp(`[${UNSPACED}]+|[^${UNSPACED}]+`, "gu");
const HAS_UNSPACED = new RegExp(`[${UNSPACED}]`, "u");
const ALPHABETIC = /^[\p{scx=Thai}\p{scx=Lao}\p{scx=Khmer}\p{scx=Myanmar}]/u;
const VOWEL_POINTS = /[\u0591-\u05BD\u05BF\u05C1\u05C2\u05C4\u05C5\u05C7\u064B-\u065F\u0670]/g;
const HALF_CHARACTER = /[\uD800-\uDBFF]$/;
const LONGEST_WORD = 64;

export const RUN_END = "\u0001";

export const isUnspaced = (word: string): boolean => HAS_UNSPACED.test(word);

const _fold = (text: string): string =>
  foldText(text.replace(/ß/g, "ss").replace(VOWEL_POINTS, ""));

function _pushRun(out: string[], run: string, asQuery: boolean): void {
  const chars = [...run];
  const size = ALPHABETIC.test(run) ? 3 : 2;
  if (chars.length < size) {
    out.push(run + RUN_END);
    return;
  }
  for (let i = 0; i + size <= chars.length; i++) out.push(chars.slice(i, i + size).join(""));
  if (asQuery) return;
  for (let k = size - 1; k > 0; k--) out.push(chars.slice(chars.length - k).join("") + RUN_END);
}

export const splitWords = (text: string, asQuery = false): string[] => {
  const out: string[] = [];
  for (const token of _fold(text).split(" ")) {
    for (const run of token.match(RUNS) ?? []) {
      if (isUnspaced(run)) _pushRun(out, run, asQuery);
      else out.push(run.length > LONGEST_WORD ? run.slice(0, LONGEST_WORD).replace(HALF_CHARACTER, "") : run);
    }
  }
  return out;
};
