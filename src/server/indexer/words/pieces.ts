import { stripAccents } from "../shared/terms";
import { isUnspaced, RUN_END, splitWords } from "./split";

export interface Piece {
  kind: "whole" | "start" | "end" | "inside";
  text: string;
}

const URL_STARTS = ["https://www.", "http://www.", "https://", "http://"];
const LOOSE_ACCENT = /[\u0300-\u036f]/;
const OPENS_APART = /^[^\p{L}\p{N}\p{M}]/u;
const ENDS_APART = /[^\p{L}\p{N}\p{M}]$/u;
const SHORTEST_CUT_WORD = 63;

export const FEWEST_CHARS_CUT = Math.floor(SHORTEST_CUT_WORD / 2);

const _urlStartIn = (needle: string): number => {
  let longest = 0;
  for (const start of URL_STARTS) {
    for (let at = 0; at < start.length; at++) {
      if (needle.startsWith(start.slice(at))) longest = Math.max(longest, start.length - at);
    }
  }
  return longest;
};

const _pieceOf = (word: string, opens: boolean, ends: boolean): Piece | null => {
  const isShortRun = word.endsWith(RUN_END);
  if (isUnspaced(word) && !isShortRun) return { kind: "whole", text: word };
  if (word.length >= SHORTEST_CUT_WORD) return opens ? { kind: "start", text: word } : null;
  return {
    kind: opens && ends ? "whole" : opens ? "start" : ends ? "end" : "inside",
    text: isShortRun && !ends ? word.slice(0, -RUN_END.length) : word,
  };
};

export const piecesOf = (needle: string): Piece[] => {
  if (URL_STARTS.some((start) => start.includes(needle))) return [];
  const skipped = _urlStartIn(needle);
  const rest = stripAccents(needle.slice(skipped));
  const words = splitWords(rest, true);
  if (words.some((word) => LOOSE_ACCENT.test(word))) return [];
  const opensApart = skipped > 0 || OPENS_APART.test(rest);
  const endsApart = ENDS_APART.test(rest);
  const pieces = words
    .map((word, i) => _pieceOf(word, i > 0 || opensApart, i < words.length - 1 || endsApart))
    .filter((piece) => piece !== null);
  return [...new Map(pieces.map((piece) => [`${piece.kind} ${piece.text}`, piece])).values()];
};

export const isQuick = ({ kind }: Piece): boolean => kind === "whole" || kind === "start";

export const fitsPiece = ({ kind, text }: Piece): ((word: string) => boolean) => {
  if (kind === "whole") return (word) => word === text;
  if (kind === "start") return (word) => word.startsWith(text);
  if (kind === "end") return (word) => word.endsWith(text) || word.length >= SHORTEST_CUT_WORD;
  return (word) => word.includes(text) || word.length >= SHORTEST_CUT_WORD;
};
