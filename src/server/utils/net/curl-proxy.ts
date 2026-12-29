import { withRemoteDns } from "./proxy-url";

export const NO_BYPASS = "";

export const curlProxyArgs = (proxyUrl: string | undefined): string[] =>
  proxyUrl ? ["--proxy", withRemoteDns(proxyUrl), "--noproxy", NO_BYPASS] : [];
