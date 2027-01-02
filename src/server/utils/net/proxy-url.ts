import { secretPattern } from "../security/secret-pattern";
import { ProxyConnectError } from "./proxy-error";

export const MASKED_PROXY = "***";

const SCHEME_RE = /^(?:[a-z][a-z0-9+.-]*:\/\/|https?:[\\/]*)/i;
const HOST_END_RE = /[/\\?#]/;
const URL_LOGIN_RE = /\/\/[^/\s?#]*@/g;
const BEARER_RE = /\b(Bearer\s+)[^\s"',]+/gi;
const SOURCE_FRAME_RE = /^ *(?:\d+ \| .*|\^)\n/gm;
const SOCKS_LOCAL_DNS_RE = /^socks(4|5)?:\/\//i;
const UNREADABLE_ERROR = "the engine threw something that can't be shown";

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

export const withRemoteDns = (proxyUrl: string): string => {
  const match = proxyUrl.match(SOCKS_LOCAL_DNS_RE);
  if (!match) return proxyUrl;
  return `${match[1] === "4" ? "socks4a" : "socks5h"}://${proxyUrl.slice(match[0].length)}`;
};

export const hideProxy = (text: string, proxyUrl: string | undefined): string => {
  const proxy = proxyUrl?.trim();
  return proxy
    ? text.replaceAll(withRemoteDns(proxy), MASKED_PROXY).replaceAll(proxy, MASKED_PROXY)
    : text;
};

const _decoded = (part: string): string => {
  try {
    return decodeURIComponent(part);
  } catch {
    return part;
  }
};

export const proxyPassword = (proxyUrl: string): string =>
  URL.canParse(proxyUrl) ? _decoded(new URL(proxyUrl).password) : proxyUrl;

export const withoutSecrets = (err: unknown, secrets: string[]): unknown => {
  try {
    const known = secretPattern(secrets);
    const mask = (text: string): string =>
      (known ? text.replace(known, MASKED_PROXY) : text)
        .replace(URL_LOGIN_RE, `//${MASKED_PROXY}@`)
        .replace(BEARER_RE, `$1${MASKED_PROXY}`);
    const shown = Bun.inspect(err);
    return mask(shown) === shown ? err : mask(shown.replace(SOURCE_FRAME_RE, ""));
  } catch {
    return UNREADABLE_ERROR;
  }
};
