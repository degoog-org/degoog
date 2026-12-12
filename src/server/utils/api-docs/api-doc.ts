import type { MiddlewareHandler } from "hono";
import { COMPOSED_HANDLER } from "hono/utils/constants";
import type { CoreApiDoc } from "../../../shared/api-doc";

const API_DOC = Symbol.for("degoog.api-doc");

type DocumentedHandler = MiddlewareHandler & { readonly [API_DOC]: CoreApiDoc };

const _isDocumented = (handler: unknown): handler is DocumentedHandler =>
  typeof handler === "function" && API_DOC in handler;

export const apiDoc = (doc: CoreApiDoc): MiddlewareHandler => {
  const passThrough: MiddlewareHandler = (_c, next) => next();
  Object.defineProperty(passThrough, API_DOC, { value: Object.freeze({ ...doc }) });
  return passThrough;
};

export const readApiDoc = (handler: unknown): CoreApiDoc | null => {
  if (_isDocumented(handler)) return handler[API_DOC];
  if (typeof handler !== "function" || !(COMPOSED_HANDLER in handler)) return null;
  return readApiDoc((handler as Record<string, unknown>)[COMPOSED_HANDLER]);
};
