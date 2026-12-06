const NO_CACHE = "no-cache";
const VERSIONED_CACHE = "private, max-age=31536000, immutable";

export const versionedCacheControl = (
  requested: string | undefined,
  current: string | undefined,
): string =>
  requested && requested === current ? VERSIONED_CACHE : NO_CACHE;
