import { foldCase } from "../../../utils/search/fold-case";

export const matchesWords = (
  fields: (string | undefined)[],
  q: string,
): boolean => {
  const words = foldCase(q).split(/\s+/).filter(Boolean);
  if (!words.length) return true;
  const haystack = foldCase(fields.filter(Boolean).join("\n"));
  return words.every((word) => haystack.includes(word));
};
