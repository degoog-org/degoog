import type { Hono } from "hono";
import type { CoreApiDoc } from "../../../shared/api-doc";
import { getTraps } from "../../extensions/honeypot/registry";
import { readApiDoc } from "./api-doc";

export const API_PATH_PREFIX = "/api/";

const DISPATCH_METHOD = "ALL";

export interface CoreRoute {
  method: string;
  path: string;
  doc: CoreApiDoc | null;
}

let _coreRoutes: CoreRoute[] = [];

const _isHoneypotPath = (path: string): boolean =>
  getTraps().some((trap) => trap.paths.includes(path));

export const isDocumentableRoute = (method: string, path: string): boolean =>
  method !== DISPATCH_METHOD &&
  path.startsWith(API_PATH_PREFIX) &&
  !_isHoneypotPath(path);

export const collectCoreRoutes = (router: Hono): CoreRoute[] => {
  const byKey = new Map<string, CoreRoute>();
  for (const { method, path, handler } of router.routes) {
    if (!isDocumentableRoute(method, path)) continue;
    const key = `${method} ${path}`;
    const doc = byKey.get(key)?.doc ?? readApiDoc(handler);
    byKey.set(key, { method, path, doc });
  }
  return [...byKey.values()];
};

export function registerCoreRoutes(router: Hono): void {
  _coreRoutes = collectCoreRoutes(router);
}

export const listCoreRoutes = (): readonly CoreRoute[] => _coreRoutes;
