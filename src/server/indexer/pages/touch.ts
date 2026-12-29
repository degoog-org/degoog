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
