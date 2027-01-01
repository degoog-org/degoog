import type { LoadedExtension } from "../folder-loader";
import type { PluginRoute } from "../../types/extension";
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
export function joinRoutes(into: PluginRoute[], routes: PluginRoute[]): void {
  for (const route of routes) {
    const known = into.some(({ method, path }) => method === route.method && path === route.path);
    if (!known) into.push(route);
  }
}
