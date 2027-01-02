import type { UrlRow } from "../types/adapter";
import { SUBSTRING_SCAN_WINDOW } from "../shared/terms";
import type { SavedPage } from "./pack";
import type { DictionaryShelf } from "./shelf";

const PAGES_PER_LOOK = 2_000;

export interface EmbeddedRequest {
  op: "embedded";
  type: string;
  query: string;
  needles: string[];
  limit: number;
}

export interface PackedPages {
  newest(before: number, limit: number): Promise<{ id: number; packed: Uint8Array }[]>;
  withOtherQuery(ids: number[], type: string, query: string): Promise<Set<number>>;
}

const _toRow = ({ url_norm: _norm, ...row }: SavedPage): UrlRow => row;

export const findEmbedded = async (
  pages: PackedPages,
  shelf: DictionaryShelf,
  { type, query, needles, limit }: Omit<EmbeddedRequest, "op">,
): Promise<UrlRow[]> => {
  const found: UrlRow[] = [];
  let before = Number.MAX_SAFE_INTEGER;
  for (let read = 0; read < SUBSTRING_SCAN_WINDOW && found.length < limit; read += PAGES_PER_LOOK) {
    const rows = await pages.newest(before, PAGES_PER_LOOK);
    if (rows.length === 0) break;
    const holding = new Map<number, UrlRow>();
    await shelf.scan(rows, ({ id }, page) => {
      const text = `${page.title}\n${page.snippet}`.toLowerCase();
      if (needles.some((needle) => text.includes(needle))) holding.set(id, _toRow(page));
    });
    const wanted = holding.size ? await pages.withOtherQuery([...holding.keys()], type, query) : new Set<number>();
    for (const [id, row] of holding) if (wanted.has(id)) found.push(row);
    before = rows[rows.length - 1].id;
    await Bun.sleep(0);
  }
  return found.slice(0, limit);
};
