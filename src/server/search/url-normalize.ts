const TRACKING_PARAMS = new Set([
  "gclid",
  "dclid",
  "gbraid",
  "wbraid",
  "fbclid",
  "msclkid",
  "yclid",
  "ttclid",
  "twclid",
  "li_fat_id",
  "mc_cid",
  "mc_eid",
  "igshid",
  "_ga",
  "_gl",
  "vero_id",
  "vero_conv",
  "wt_mc",
]);

import { logger } from "../utils/logger";
import { applyClearUrls } from "./clearurls";

export const cleanUrl = (url: string): string => {
  try {
    const parsed = new URL(url);
    parsed.hash = "";
    parsed.pathname = parsed.pathname.replace(/\/{2,}/g, "/");
    const keys = Array.from(parsed.searchParams.keys());
    for (const k of keys) {
      const lk = k.toLowerCase();
      if (lk.startsWith("utm_") || TRACKING_PARAMS.has(lk)) {
        parsed.searchParams.delete(k);
      }
    }
    // The static list above is the floor and runs even when the ruleset has not loaded. ClearURLs
    // adds the site-specific rules and unwraps redirector links on top of it.
    const cleaned = new URL(applyClearUrls(parsed.href));
    cleaned.hash = "";
    return cleaned.href === `${cleaned.origin}/` ? cleaned.origin : cleaned.href;
  } catch (err) {
    logger.debug("search", `cleanUrl failed for "${url}"`, err);
    return url;
  }
};

const _dedupeKey = (url: string, cleaned: string): string => {
  try {
    const parsed = new URL(cleaned);
    parsed.hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
    return parsed.href.replace(/\/+$/, "");
  } catch (err) {
    logger.debug("search", `normalizeUrl failed for "${url}"`, err);
    return url;
  }
};

export const normalizeUrl = (url: string): string => _dedupeKey(url, cleanUrl(url));

interface ResultUrls {
  raw: string;
  cleaned: string;
  normalized: string;
}

// Every engine that answers triggers a full re-merge, so this saves cleaning the same urls over and over.
const _urlsByResult = new WeakMap<object, ResultUrls>();

export const resultUrls = (result: { url: string }): ResultUrls => {
  const known = _urlsByResult.get(result);
  if (known && known.raw === result.url) return known;
  const cleaned = cleanUrl(result.url);
  const urls = { raw: result.url, cleaned, normalized: _dedupeKey(result.url, cleaned) };
  _urlsByResult.set(result, urls);
  return urls;
};

export const urlIsGif = (url?: string): boolean =>
  !!url && url.split(/[?#]/, 1)[0].toLowerCase().endsWith(".gif");
