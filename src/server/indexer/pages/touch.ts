import type { IndexRow } from "../recorders/default";
import type { SavedPage } from "./pack";

export const SEEN_AGAIN_MS = 86_400_000;
const HAS_DATE = /"publishedAt":"[0-9-]+"/;
const FILLABLE = ["thumbnail", "image_url", "is_gif", "duration", "extras_json"] as const;

export const changesPage = (saved: SavedPage & { last_seen: number }, row: IndexRow, now: number): boolean =>
  saved.last_seen < now - SEEN_AGAIN_MS ||
  saved.title.length < row.title.length ||
  saved.snippet.length < row.snippet.length ||
  FILLABLE.some((field) => saved[field] === null && row[field] !== null) ||
  (HAS_DATE.test(row.extras_json ?? "") && !HAS_DATE.test(saved.extras_json ?? ""));

export const mergeTwin = <Page extends SavedPage & { first_seen: number; last_seen: number }>(
  packed: Page,
  plain: Page,
): Page => ({
  ...plain,
  title: plain.title.length > packed.title.length ? plain.title : packed.title,
  snippet: plain.snippet.length > packed.snippet.length ? plain.snippet : packed.snippet,
  thumbnail: packed.thumbnail ?? plain.thumbnail,
  image_url: packed.image_url ?? plain.image_url,
  is_gif: packed.is_gif ?? plain.is_gif,
  duration: packed.duration ?? plain.duration,
  extras_json: HAS_DATE.test(plain.extras_json ?? "") && !HAS_DATE.test(packed.extras_json ?? "")
    ? plain.extras_json
    : (packed.extras_json ?? plain.extras_json),
  first_seen: Math.min(packed.first_seen, plain.first_seen),
  last_seen: Math.max(packed.last_seen, plain.last_seen),
});

const _parse = (json: string | null): Record<string, unknown> | null => {
  try {
    const value: unknown = JSON.parse(json ?? "");
    return value !== null && typeof value === "object" && !Array.isArray(value) ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
};

const _joinExtras = (saved: string | null, fresh: string | null): string | null => {
  const before = _parse(saved);
  const publishedAt = _parse(fresh)?.publishedAt;
  if (!before || !publishedAt || before.publishedAt) return saved ?? fresh;
  return JSON.stringify({ ...before, publishedAt });
};

export interface OpenPage extends SavedPage {
  id: number;
  first_seen: number;
  last_seen: number;
}

export const newPage = (id: number, row: SavedPage, firstSeen: number, lastSeen: number): OpenPage => {
  const { url_norm, url, source_engine, title, snippet, thumbnail, image_url, is_gif, duration, extras_json } = row;
  return {
    id, url_norm, url, source_engine, title, snippet, thumbnail, image_url, is_gif, duration, extras_json,
    first_seen: firstSeen, last_seen: lastSeen,
  };
};

const BLANK = {
  title: "", snippet: "", thumbnail: null, image_url: null, is_gif: null, duration: null, extras_json: null,
};

export const blankPage = (id: number, row: SavedPage, firstSeen: number, lastSeen: number): OpenPage =>
  newPage(id, { ...row, ...BLANK }, firstSeen, lastSeen);

export const refreshPage = (saved: OpenPage, row: SavedPage, now: number): OpenPage => ({
  ...saved,
  title: row.title.length > saved.title.length ? row.title : saved.title,
  snippet: row.snippet.length > saved.snippet.length ? row.snippet : saved.snippet,
  thumbnail: saved.thumbnail ?? row.thumbnail,
  image_url: saved.image_url ?? row.image_url,
  is_gif: saved.is_gif ?? row.is_gif,
  duration: saved.duration ?? row.duration,
  extras_json: _joinExtras(saved.extras_json, row.extras_json),
  last_seen: now,
});
