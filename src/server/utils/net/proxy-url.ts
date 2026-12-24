import { ProxyConnectError } from "./proxy-error";

export const MASKED_PROXY = "***";

const SCHEME_RE = /^(?:[a-z][a-z0-9+.-]*:\/\/|https?:[\\/]*)/i;
const HOST_END_RE = /[/\\?#]/;
const URL_LOGIN_RE = /\/\/[^/\s?#]*@/g;

const _notValid = (): ProxyConnectError => new ProxyConnectError("Proxy URL is not valid");

export const refuseSpilledLogin = (proxyUrl: string): void => {
  const line = proxyUrl.trim().replace(SCHEME_RE, "");
  const hostEnd = line.search(HOST_END_RE);
  if (hostEnd >= 0 && line.lastIndexOf("@") > hostEnd) throw _notValid();
};

export const parseProxy = (proxyUrl: string): URL => {
  refuseSpilledLogin(proxyUrl);
  const parsed = URL.canParse(proxyUrl) ? new URL(proxyUrl) : null;
  if (!parsed?.hostname) throw _notValid();
  return parsed;
};

export const hideProxy = (text: string, proxyUrl: string | undefined): string => {
  const proxy = proxyUrl?.trim();
  return proxy ? text.replaceAll(proxy, MASKED_PROXY) : text;
};

export const withoutLogins = (err: unknown): unknown => {
  const shown = Bun.inspect(err);
  const hidden = shown.replace(URL_LOGIN_RE, `//${MASKED_PROXY}@`);
  return hidden === shown ? err : hidden;
};
