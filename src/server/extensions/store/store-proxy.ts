import { buildProxyFetch, pickBatter } from "../../utils/net/outgoing";
import { asBoolean } from "../../utils/settings/plugin-settings";
import { getInstanceSettings } from "../../utils/settings/server-settings";

export const storeProxied = async (): Promise<boolean> => {
  const settings = await getInstanceSettings();
  return asBoolean(settings.proxyEnabled) && asBoolean(settings.proxyStoreEnabled);
};

export const storeFetch = async (url: string, init: RequestInit): Promise<Response> => {
  if (!(await storeProxied())) return fetch(url, init);
  const proxy = await pickBatter(undefined, new URL(url).hostname);
  return buildProxyFetch(proxy?.url)(url, init);
};
