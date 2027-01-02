export enum ResultCompression {
  Brotli = "brotli",
  Zstd = "zstd",
  Gzip = "gzip",
  Off = "off",
}

export const RESULT_COMPRESSION_VALUES: readonly string[] = Object.freeze(
  Object.values(ResultCompression),
);

export const DEFAULT_RESULT_COMPRESSION = ResultCompression.Brotli;

export const isResultCompression = (value: unknown): value is ResultCompression =>
  typeof value === "string" && RESULT_COMPRESSION_VALUES.includes(value);
