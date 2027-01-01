import { inspect } from "bun";
import { isRecord } from "../../../shared/utils/is-record";

const ADDRESS = /\b[a-z][a-z\d+.-]*:\/+[^\n]+/gi;
const HIDDEN = "<address>";

const _named = (err: unknown, message: string): Error => {
  const { name, code } = isRecord(err)
    ? err
    : { name: "Error", code: undefined };
  return Object.assign(
    new Error(message),
    { name: String(name) },
    typeof code === "string" && { code },
  );
};

const _hide = (text: string): string => text.replace(ADDRESS, HIDDEN);

export const requestError = (err: unknown): Error => {
  const { name, code } = _named(err, "") as Error & { code?: string };
  const shown = _named(err, `The request failed (${code ?? name})`);
  const reason = _hide(err instanceof Error ? err.message : String(err));
  return Object.defineProperty(shown, "reason", { value: reason });
};

export const withoutAddresses = (err: unknown): unknown => {
  if (typeof err === "string") return _hide(err);
  if (inspect(err).search(ADDRESS) === -1) return err;
  if (!(err instanceof Error)) return _hide(inspect(err));
  const clean = _named(err, _hide(err.message));
  clean.stack = err.stack && _hide(err.stack);
  return clean;
};

export const hidingAddresses =
  <A extends unknown[], R>(run: (...args: A) => Promise<R>) =>
  async (...args: A): Promise<R> => {
    try {
      return await run(...args);
    } catch (err) {
      throw withoutAddresses(err);
    }
  };
