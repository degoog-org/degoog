import { logger } from "../../utils/logger";

const A_LINE = /[^\s()/\\]+\.[jt]sx?:\d+/;
const _told = new Set<string>();

const _where = (err: unknown, folder: string): string => {
  const frames = err instanceof Error ? (err.stack ?? "").split("\n") : [];
  const line = frames.find((frame) => frame.includes(`/${folder}/`))?.match(A_LINE)?.[0];
  return line ? ` at ${line}` : "";
};

function _tell(folder: string, what: string, err: unknown): void {
  const kind = err instanceof Error ? err.name : typeof err;
  const message = `${folder}: ${what} failed with a ${kind}${_where(err, folder)}, so there is no panel. LOG_LEVEL=debug shows all of it`;
  if (_told.has(message)) return;
  _told.add(message);
  logger.warn("extensions", message);
}

export const tellingFailure =
  <A extends unknown[], R>(folder: string, what: string, run: (...args: A) => R) =>
  (...args: A): R => {
    try {
      const result = run(...args);
      if (result instanceof Promise) result.catch((err: unknown) => _tell(folder, what, err));
      return result;
    } catch (err) {
      _tell(folder, what, err);
      throw err;
    }
  };
