const SHORT_SECRET_LENGTH = 8;
const VALUE_START = `(?<=[=:/"'])`;
const VALUE_END = `(?=$|[\\s&"',;/@)\\]}#?])`;
const PLAIN_RE = /[A-Za-z0-9]/;
const BASE64_SHIFTS = [0, 1, 2];
const BASE64_SOURCES = ["utf8", "latin1"] as const;
const BITS_PER_BYTE = 8;
const BITS_PER_BASE64_CHAR = 6;

const _literal = (text: string): string => text.replace(/[\\^$.*+?()[\]{}|/-]/g, "\\$&");

const _anyCase = (hex: string): string =>
  hex.replace(/[a-f]/gi, (c) => `[${c.toLowerCase()}${c.toUpperCase()}]`);

const _hex = (value: number, width: number): string =>
  _anyCase(value.toString(16).padStart(width, "0"));

const _percentEncoded = (char: string): string =>
  [...Buffer.from(char)].map((byte) => `%(?:25)*${_hex(byte, 2)}`).join("");

const _unicodeEscaped = (char: string): string =>
  char
    .split("")
    .map((unit) => `\\\\u${_hex(unit.charCodeAt(0), 4)}`)
    .join("");

const _charPattern = (char: string): string => {
  if (PLAIN_RE.test(char)) return char;
  const forms = [
    _percentEncoded(char),
    _unicodeEscaped(char),
    _literal(JSON.stringify(char).slice(1, -1)),
    `\\\\?${_literal(char)}`,
    ...(char === " " ? ["\\+"] : []),
  ];
  return `(?:${[...new Set(forms)].join("|")})`;
};

const _base64Pattern = (secret: Buffer, shift: number): string => {
  const bytes = Buffer.concat([Buffer.alloc(shift), secret]);
  const from = Math.ceil((shift * BITS_PER_BYTE) / BITS_PER_BASE64_CHAR);
  const to = Math.floor((bytes.length * BITS_PER_BYTE) / BITS_PER_BASE64_CHAR);
  const core = bytes.toString("base64").slice(from, to);
  return `${core.replaceAll("+", "[+-]").replaceAll("/", "[/_]")}[\\w+/-]?={0,2}`;
};

const _secretPattern = (secret: string): string => {
  const written = [...secret].map(_charPattern).join("");
  if (secret.length < SHORT_SECRET_LENGTH) return `${VALUE_START}${written}${VALUE_END}`;
  const encoded = BASE64_SOURCES.flatMap((source) =>
    BASE64_SHIFTS.map((shift) => _base64Pattern(Buffer.from(secret, source), shift)),
  );
  return [...new Set([written, ...encoded])].join("|");
};

export const secretPattern = (secrets: string[]): RegExp | null => {
  const known = [...new Set(secrets.map((s) => s.trim()).filter(Boolean))];
  if (known.length === 0) return null;
  known.sort((a, b) => b.length - a.length);
  return new RegExp(known.map(_secretPattern).join("|"), "g");
};
