import { getBasePath } from "../../utils/net/base-url";

const MARK = "~";

export const toolkitRoutes = (folder: string): string => `${getBasePath()}/api/plugin/${MARK}${folder}`;

export const readRouteAddress = (id: string): { id: string; isNewVersion: boolean } => {
  const isNewVersion = id.startsWith(MARK);
  return { id: isNewVersion ? id.slice(MARK.length) : id, isNewVersion };
};
