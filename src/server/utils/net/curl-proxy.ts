import { withRemoteDns } from "./proxy-url";

export const NO_BYPASS = "";

const ENV_PROXIES = ["http_proxy", "https_proxy", "all_proxy"];

export function dropStrayNoProxy(env: Record<string, string | undefined> = process.env): void {
  if (ENV_PROXIES.some((name) => env[name] || env[name.toUpperCase()])) return;
  delete env.NO_PROXY;
  delete env.no_proxy;
}

export const curlProxyArgs = (proxyUrl: string | undefined): string[] =>
  proxyUrl ? ["--proxy", withRemoteDns(proxyUrl), "--noproxy", NO_BYPASS] : [];
