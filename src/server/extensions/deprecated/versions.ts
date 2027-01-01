import type { LoadedExtension } from "../folder-loader";
import type { PluginRoute } from "../../types/extension";
import type { RouteEntry } from "../plugin-routes/registry";
import type { Side } from "./side";

const _otherVersion = (
  loaded: LoadedExtension[],
  { base, toolkit }: LoadedExtension,
): LoadedExtension | undefined =>
  loaded.find((other) => other.base === base && other.toolkit !== toolkit);

/** @deprecated old extension system */
export const sideAmong = (
  loaded: LoadedExtension[],
  extension: LoadedExtension,
): Side | undefined => {
  if (!_otherVersion(loaded, extension)) return undefined;
  return extension.toolkit ? "new" : "old";
};

/** @deprecated old extension system */
export function joinRoutes(known: RouteEntry, routes: PluginRoute[]): void {
  known.newRoutes = routes;
  const added = routes.filter(
    (route) =>
      !known.routes.some(
        ({ method, path }) => method === route.method && path === route.path,
      ),
  );
  known.routes = [...known.routes, ...added];
}
