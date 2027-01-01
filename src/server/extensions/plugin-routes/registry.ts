import type { PluginRoute } from "../../types/extension";
import { pluginsDir } from "../../utils/paths";
import { normalizePath } from "../../utils/net/route-path";
import { makeExtID } from "../../utils/extension-support/extension-id";
import { loadPluginAssets, lockinNameSpace } from "../../utils/extension-support/plugin-assets";
import { bootCircuitFromPath } from "../../utils/extension-support/translation-circuit";
import { joinRoutes } from "../deprecated/versions";
import { loadFolders, whileLoading, type LoadedExtension } from "../folder-loader";
import { hasParts } from "../toolkit/translate";

export interface RouteEntry {
  pluginId: string;
  routes: PluginRoute[];
  /** @deprecated old extension system */
  newRoutes?: PluginRoute[];
}

const DEBUG_TAG = "plugin-routes";

let _entries: RouteEntry[] = [];

function isPluginRoute(val: unknown): val is PluginRoute {
  if (typeof val !== "object" || val === null) return false;
  const r = val as Record<string, unknown>;
  return (
    typeof r.method === "string" &&
    ["get", "post", "put", "delete", "patch"].includes(r.method as string) &&
    typeof r.path === "string" &&
    typeof r.handler === "function"
  );
}

export const extractRoutes = (mod: Record<string, unknown>): PluginRoute[] => {
  const routes =
    mod.routes ?? (mod.default as Record<string, unknown> | undefined)?.routes;
  if (
    !Array.isArray(routes) ||
    !(routes as unknown[]).every(isPluginRoute) ||
    routes.length === 0
  ) {
    return [];
  }
  return (routes as PluginRoute[]).map((r) => ({
    ...r,
    path: normalizePath(r.path),
  }));
};

export const listPluginRouteEntries = (): readonly RouteEntry[] => _entries;

export const clearPluginRoutes = (): void => {
  _entries = [];
};

const _routeEntry = async (
  folderName: string,
  entryPath: string,
  mod: Record<string, unknown>,
): Promise<RouteEntry | null> => {
  const routes = extractRoutes(mod);
  if (routes.length === 0) return null;
  const t = await bootCircuitFromPath(entryPath);
  for (const route of routes) {
    route.t = t;
  }
  return { pluginId: folderName, routes };
};

function _addEntry(into: RouteEntry[], entry: RouteEntry | null): void {
  if (!entry) return;
  const known = into.find((e) => e.pluginId === entry.pluginId);
  /** @deprecated old extension system */
  if (known) return joinRoutes(known, entry.routes);
  into.push(entry);
}

export const registerPluginRoutesFromModule = async (
  folderName: string,
  entryPath: string,
  mod: Record<string, unknown>,
): Promise<void> => {
  if (_entries.some((e) => e.pluginId === folderName)) return;
  _addEntry(_entries, await _routeEntry(folderName, entryPath, mod));
};

async function _loadWithoutParts({ toolkit, base, entryPath, mod }: LoadedExtension): Promise<void> {
  if (!toolkit || hasParts(mod)) return;
  const id = makeExtID(base, "command");
  lockinNameSpace(base, `commands/${id}`);
  await loadPluginAssets(entryPath, base, id);
}

export async function initPluginRoutes(): Promise<void> {
  const next: RouteEntry[] = [];
  for (const extension of await loadFolders(pluginsDir(), { debugTag: DEBUG_TAG })) {
    const { base, entryPath, mod } = extension;
    _addEntry(next, await _routeEntry(base, entryPath, mod));
    await whileLoading(extension, () => _loadWithoutParts(extension));
  }
  _entries = next;
}

export function resolvePluginFolderId(requestedId: string): string {
  if (_entries.some((e) => e.pluginId === requestedId)) return requestedId;
  const legacy = _entries.find((e) => e.pluginId.endsWith(`-${requestedId}`));
  return legacy?.pluginId ?? requestedId;
}

export function findPluginRoute(
  pluginId: string,
  method: string,
  path: string,
  isNewVersion = false,
): PluginRoute | null {
  const resolved = resolvePluginFolderId(pluginId);
  const entry = _entries.find((e) => e.pluginId === resolved);
  if (!entry) return null;
  const normalized = path.replace(/^\/+/, "").replace(/\/+$/, "") || "";
  const want = normalized ? `/${normalized}` : "/";
  const routes = isNewVersion ? [...(entry.newRoutes ?? []), ...entry.routes] : entry.routes;
  return (
    routes.find(
      (r) => r.method === method.toLowerCase() && r.path === want,
    ) ?? null
  );
}
