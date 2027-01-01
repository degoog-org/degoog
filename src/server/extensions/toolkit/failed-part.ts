import { warnOnce } from "./warn-once";

const A_LINE = /[^\s()/\\]+\.[jt]sx?:\d+/;

const _withArticle = (kind: string): string =>
  `${/^[aeiou]/i.test(kind) ? "an" : "a"} ${kind}`;

const _where = (err: unknown, folder: string): string => {
  const frames = err instanceof Error ? (err.stack ?? "").split("\n") : [];
  const line = frames
    .find((frame) => frame.includes(`/${folder}/`))
    ?.match(A_LINE)?.[0];
  return line ? ` at ${line}` : "";
};

function _tell(
  folder: string,
  what: string,
  outcome: string,
  err: unknown,
): void {
  const kind = err instanceof Error ? err.name : typeof err;
  warnOnce(
    `${folder}: ${what} failed with ${_withArticle(kind)}${_where(err, folder)}, so ${outcome}. LOG_LEVEL=debug shows all of it`,
  );
}

export const tellingFailure =
  <A extends unknown[], R>(
    folder: string,
    what: string,
    outcome: string,
    run: (...args: A) => R,
  ) =>
  (...args: A): R => {
    try {
      const result = run(...args);
      if (result instanceof Promise)
        result.catch((err: unknown) => _tell(folder, what, outcome, err));
      return result;
    } catch (err) {
      _tell(folder, what, outcome, err);
      throw err;
    }
  };
