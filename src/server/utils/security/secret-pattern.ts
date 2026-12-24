const SHORT_SECRET_LENGTH = 8;
const VALUE_START = `(?<=[=:/"'])`;
const VALUE_END = `(?=$|[\\s&"',;/@)\\]}#?])`;
const PLAIN_RE = /[A-Za-z0-9]/;

const _literal = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");

const _percentEncoded = (char: string): string =>
  [...Buffer.from(char)].map((byte) => `%${byte.toString(16).toUpperCase().padStart(2, "0")}`).join("");

const _charPattern = (char: string): string =>
  PLAIN_RE.test(char)
    ? char
    : `(?:${_literal(char)}|${_percentEncoded(char)}${char === " " ? "|\\+" : ""})`;

const _secretPattern = (secret: string): string => {
  const written = [...secret].map(_charPattern).join("");
  return secret.length < SHORT_SECRET_LENGTH ? `${VALUE_START}${written}${VALUE_END}` : written;
};

export const secretPattern = (secrets: string[]): RegExp | null => {
  const known = [...new Set(secrets.map((s) => s.trim()).filter(Boolean))];
  if (known.length === 0) return null;
  known.sort((a, b) => b.length - a.length);
  return new RegExp(known.map(_secretPattern).join("|"), "g");
};
