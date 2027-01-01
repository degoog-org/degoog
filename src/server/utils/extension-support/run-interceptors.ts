import { getInterceptors } from "../../extensions/interceptors/registry";
import { createCache, useCache } from "../cache/cache";
import { outgoingFetch } from "../net/outgoing";
import { logger } from "../logger";
import { isDisabled } from "../settings/plugin-settings";
import type { InterceptorOverrides } from "../../types/extension";
import { withoutSearches } from "../../extensions/known-secrets";

export const runIntercepts = async (
  query: string,
  lang?: string,
): Promise<{ query: string; overrides: InterceptorOverrides }> => {
  const interceptors = getInterceptors();
  if (interceptors.length === 0) return { query, overrides: {} };

  let current = query;
  const merged: InterceptorOverrides = {};

  for (const interceptor of interceptors) {
    const sid = interceptor.settingsId;
    if (sid && (await isDisabled(sid))) continue;

    try {
      const result = await interceptor.intercept(current, {
        fetch: outgoingFetch as (url: string, init?: RequestInit) => Promise<Response>,
        createCache,
        useCache,
        lang,
      });
      current = result.query;
      if (result.overrides) Object.assign(merged, result.overrides);
    } catch (err) {
      logger.debug(
        "interceptors",
        `${interceptor.name} threw`,
        await withoutSearches(err),
      );
    }
  }

  return { query: current, overrides: merged };
};
