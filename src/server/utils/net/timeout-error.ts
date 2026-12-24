const TIMEOUT_NAME = "TimeoutError";

export class TimeoutError extends Error {
  override name = TIMEOUT_NAME;
}

const _isNamedTimeout = (err: unknown): boolean => {
  const name = (err as { name?: unknown } | null | undefined)?.name;
  return typeof name === "string" && name.endsWith(TIMEOUT_NAME);
};

export const isTimeoutError = (err: unknown): boolean =>
  _isNamedTimeout(err) || _isNamedTimeout((err as { cause?: unknown } | null | undefined)?.cause);
