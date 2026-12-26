const SHORT_SECRET_LENGTH = 8;
const TINY_SECRET_LENGTH = 4;
const WORD_START = "(?<![A-Za-z0-9])";
const WORD_END = "(?![A-Za-z0-9])";
const VALUE_START = `(?<=[=:/"'])`;
const VALUE_END = `(?=$|[\\s&"',;/@)\\]}#?])`;
const PLAIN_RE = /[A-Za-z0-9]/;
const HEX_LETTER_RE = /[a-f]/;

const _literal = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");

const _hexDigit = (digit: string): string =>
  HEX_LETTER_RE.test(digit) ? `[${digit}${digit.toUpperCase()}]` : digit;

const _percentEncoded = (char: string): string =>
  [...Buffer.from(char)]
    .map((byte) => `%${[...byte.toString(16).padStart(2, "0")].map(_hexDigit).join("")}`)
    .join("");

const _charPattern = (char: string): string =>
  PLAIN_RE.test(char)
    ? char
    : `(?:${_literal(char)}|${_percentEncoded(char)}${char === " " ? "|\\+" : ""})`;

const _secretPattern = (secret: string): string => {
  const written = [...secret].map(_charPattern).join("");
  if (secret.length < TINY_SECRET_LENGTH) return `${VALUE_START}${written}${VALUE_END}`;
  return secret.length < SHORT_SECRET_LENGTH ? `${WORD_START}${written}${WORD_END}` : written;
};

const _escaped = (secret: string): string => JSON.stringify(secret).slice(1, -1);

export const secretPattern = (secrets: string[]): RegExp | null => {
  const saved = secrets.map((s) => s.trim()).filter(Boolean);
  const known = [...new Set(saved.flatMap((s) => [s, _escaped(s)]))];
  if (known.length === 0) return null;
  known.sort((a, b) => b.length - a.length);
  return new RegExp(known.map(_secretPattern).join("|"), "g");
};
