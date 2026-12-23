export const MASKED_PROXY = "***";

export const parseProxy = (proxyUrl: string): URL => {
  const parsed = URL.canParse(proxyUrl) ? new URL(proxyUrl) : null;
  if (!parsed?.hostname) throw new Error("Proxy URL is not valid");
  return parsed;
};

export const hideProxy = (text: string, proxyUrl: string | undefined): string => {
  const proxy = proxyUrl?.trim();
  return proxy ? text.replaceAll(proxy, MASKED_PROXY) : text;
};
