const _seedOf = (text: string): number =>
  [...text].reduce(
    (seed, letter) =>
      Math.imul(seed ^ (letter.codePointAt(0) ?? 0), 16777619) >>> 0,
    2166136261,
  );

export type Roll = (low?: number, high?: number) => number;

export const diceFor = (text: string): Roll => {
  let state = _seedOf(text);
  return (low = 0, high = 1) => {
    state = (state + 0x6d2b79f5) >>> 0;
    let mixed = Math.imul(state ^ (state >>> 15), 1 | state);
    mixed ^= mixed + Math.imul(mixed ^ (mixed >>> 7), 61 | mixed);
    return low + (((mixed ^ (mixed >>> 14)) >>> 0) / 4294967296) * (high - low);
  };
};
