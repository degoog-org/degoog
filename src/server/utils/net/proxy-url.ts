import { ProxyConnectError } from "./proxy-error";

export const MASKED_PROXY = "***";

const SCHEME_RE = /^(?:[a-z][a-z0-9+.-]*:\/\/|https?:[\\/]*)/i;
const HOST_END_RE = /[/\\?#]/;
const URL_LOGIN_RE = /\/\/[^/\s?#]*@/g;
const URL_KEY_RE = /([?&][\w-]*(?:key|token|secret|password|pass|auth|sig)=)[^&\s"#]+/gi;
const BEARER_RE = /\b(Bearer\s+)[^\s"',]+/gi;
const SOURCE_FRAME_RE = /^ *(?:\d+ \| .*|\^)\n/gm;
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

export const hideProxy = (text: string, proxyUrl: string | undefined): string => {
  const proxy = proxyUrl?.trim();
  return proxy ? text.replaceAll(proxy, MASKED_PROXY) : text;
};

const _mask = (text: string): string =>
  text
    .replace(URL_LOGIN_RE, `//${MASKED_PROXY}@`)
    .replace(URL_KEY_RE, `$1${MASKED_PROXY}`)
    .replace(BEARER_RE, `$1${MASKED_PROXY}`);

export const withoutSecrets = (err: unknown): unknown => {
  try {
    const shown = Bun.inspect(err);
    return _mask(shown) === shown ? err : _mask(shown.replace(SOURCE_FRAME_RE, ""));
  } catch {
    return UNREADABLE_ERROR;
  }
};
