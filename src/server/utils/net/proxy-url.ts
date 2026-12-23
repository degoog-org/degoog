import { ProxyConnectError } from "./proxy-error";

export const MASKED_PROXY = "***";

const SCHEME_RE = /^(?:[a-z][a-z0-9+.-]*:\/\/|https?:[\\/]*)/i;
const LOGIN_PAST_HOST_RE = /[/\\?#].*@/s;

const _notValid = (): ProxyConnectError => new ProxyConnectError("Proxy URL is not valid");

export const refuseSpilledLogin = (proxyUrl: string): void => {
  if (LOGIN_PAST_HOST_RE.test(proxyUrl.trim().replace(SCHEME_RE, ""))) throw _notValid();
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
