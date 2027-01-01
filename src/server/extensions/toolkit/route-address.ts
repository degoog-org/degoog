import {
  ROUTES_MARK,
  extensionFile,
  extensionRoutes,
} from "../../../shared/extension-address";
import { getBasePath } from "../../utils/net/base-url";

export const toolkitRoutes = (folder: string): string =>
  extensionRoutes(getBasePath(), folder);

export const toolkitFile = (folder: string, name: string): string =>
  extensionFile(getBasePath(), folder, name);

export const readRouteAddress = (
  id: string,
): { id: string; isNewVersion: boolean } => {
  const isNewVersion = id.startsWith(ROUTES_MARK);
  return { id: isNewVersion ? id.slice(ROUTES_MARK.length) : id, isNewVersion };
};
