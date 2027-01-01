export const ROUTES_MARK = "~";

const CLIENT_SCRIPT = /\.client\.js$/;

export const extensionRoutes = (base: string, folder: string): string =>
  `${base}/api/plugin/${ROUTES_MARK}${folder}`;

export const extensionFile = (
  base: string,
  folder: string,
  name: string,
): string =>
  `${base}/${CLIENT_SCRIPT.test(name) ? "extensions" : "plugins"}/${folder}/${name.replace(/^\/+/, "")}`;
