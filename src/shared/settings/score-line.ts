const SCORE_SEPARATOR = "|";

export const splitScoreLine = (line: string): [string, string] => {
  const sep = line.lastIndexOf(SCORE_SEPARATOR);
  if (sep === -1) return [line.trim(), ""];
  return [line.slice(0, sep).trim(), line.slice(sep + 1).trim()];
};
