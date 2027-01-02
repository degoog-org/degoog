import { createHash } from "crypto";
import { TTL_MS } from "../cache/cache";

const NO_CACHE = "no-cache";
const VERSIONED_CACHE = "private, max-age=31536000, immutable";
export const STATIC_ASSET_CACHE = `public, max-age=${Math.floor(TTL_MS / 1000)}`;

export const cssVersion = (css: string): string =>
  createHash("sha256").update(css).digest("hex").slice(0, 12);

export const versionedCacheControl = (
  requested: string | undefined,
  current: string | undefined,
): string =>
  requested && requested === current ? VERSIONED_CACHE : NO_CACHE;
