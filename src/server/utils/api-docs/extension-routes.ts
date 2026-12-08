import type { ApiSourceKind } from "../../../shared/api-doc";
import type { PluginRoute } from "../../types/extension";
import { listPluginRouteEntries } from "../../extensions/plugin-routes/registry";
import {
  ENGINE_ROUTE_PREFIX,
  listEngineRouteEntries,
} from "../../extensions/engines/engine-routes";
import { listUovadipasquaRoutes } from "../../extensions/uovadipasqua/registry";
import { getPluginSettingsIds } from "../extension-support/plugin-assets";
import { isDisabled } from "../settings/plugin-settings";

export const PLUGIN_ROUTE_PREFIX = "/api/plugin";
export const UOVADIPASQUA_ROUTE_PREFIX = "/api/uovadipasqua";

export interface ExtensionRoute {
  source: Exclude<ApiSourceKind, "core">;
  sourceId: string;
  path: string;
  route: PluginRoute;
  disabled: boolean;
}

const _anyDisabled = async (ids: string[]): Promise<boolean> => {
  for (const id of ids) {
    if (await isDisabled(id)) return true;
  }
  return false;
};

const _expand = (
  source: ExtensionRoute["source"],
  sourceId: string,
  prefix: string,
  routes: readonly PluginRoute[],
  disabled: boolean,
): ExtensionRoute[] =>
  routes.map((route) => ({
    source,
    sourceId,
    path: `${prefix}/${sourceId}${route.path}`,
    route,
    disabled,
  }));

export const listExtensionRoutes = async (): Promise<ExtensionRoute[]> => {
  const plugins = await Promise.all(
    listPluginRouteEntries().map(async ({ pluginId, routes }) =>
      _expand(
        "plugin",
        pluginId,
        PLUGIN_ROUTE_PREFIX,
        routes,
        await _anyDisabled(getPluginSettingsIds(pluginId)),
      ),
    ),
  );
  const engines = await Promise.all(
    listEngineRouteEntries().map(async (entry) =>
      _expand(
        "engine",
        entry.folder ?? entry.id,
        ENGINE_ROUTE_PREFIX,
        entry.routes ?? [],
        await isDisabled(entry.id),
      ),
    ),
  );
  const eggs = listUovadipasquaRoutes().map(([id, routes]) =>
    _expand("uovadipasqua", id, UOVADIPASQUA_ROUTE_PREFIX, routes, false),
  );
  return [...plugins, ...engines, ...eggs].flat();
};
