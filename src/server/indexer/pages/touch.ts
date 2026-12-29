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
