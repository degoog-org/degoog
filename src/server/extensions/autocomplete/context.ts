import type { AutocompleteContext } from "../../types/extension";
import { asBoolean, asString } from "../../utils/settings/plugin-settings";
import { extensionFetch } from "../../utils/net/extension-fetch";
import { createCache, useCache } from "../../utils/cache/cache";
import { getRandomUserAgent } from "../../utils/net/user-agents";
import { getInstanceSettings } from "../../utils/settings/server-settings";

const _resolveLang = (
  globalSettings: Record<string, string | string[] | boolean>,
): string => {
  if (asBoolean(globalSettings.languagesEnabled)) {
    const first = asString(globalSettings.languages ?? "")
      .split(/[\n,]/)
      .map((s) => s.trim().toLowerCase())
      .find((s) => /^[a-z]{2,3}$/.test(s));
    if (first) return first;
  }
  return (
    (process.env.DEGOOG_DEFAULT_SEARCH_LANGUAGE || "")
      .trim()
      .split(/[-_]/)[0]
      .toLowerCase() || "en"
  );
};

export const buildProviderContext = async (
  providerId: string,
): Promise<AutocompleteContext> => {
  const globalSettings = await getInstanceSettings();
  return {
    fetch: extensionFetch(providerId),
    lang: _resolveLang(globalSettings),
    userAgent: () => getRandomUserAgent(),
    createCache,
    useCache,
  };
};
