import type { TransactionSql } from "postgres";
import type { IndexRow } from "../../recorders/default";
import { urlKey, type SavedPage } from "../../pages/pack";
import { changesPage } from "../../pages/touch";
import { pgShelf } from "./page-schema";
import { stripAccents } from "../../shared/terms";

export interface PackedRow {
  id: string;
  first_seen: string;
  last_seen: string;
  packed: Uint8Array;
}

export interface OpenPage extends SavedPage {
  id: number;
  first_seen: number;
  last_seen: number;
}

export const foldSource = (row: { title: string; snippet: string; url: string }): string =>
  stripAccents(`${row.title ?? ""} ${row.snippet ?? ""} ${row.url ?? ""}`);

export const openPages = async (tx: TransactionSql, schema: string, rows: PackedRow[]): Promise<OpenPage[]> => {
  const opened = await pgShelf(tx, schema).openWhole<Omit<PackedRow, "packed">>(rows);
  return opened.map((r) => ({
    ...r,
    id: Number(r.id),
    first_seen: Number(r.first_seen),
    last_seen: Number(r.last_seen),
  }));
};

export const insertPlain = async (
  tx: TransactionSql,
  schema: string,
  pages: OpenPage[],
  withFold: boolean,
): Promise<void> => {
  if (pages.length === 0) return;
  const rows = pages.map(
    ({ id, url_norm, url, source_engine, title, snippet, thumbnail, image_url, is_gif, duration, extras_json, first_seen, last_seen }) => ({
      id, url_norm, url, source_engine, title, snippet, thumbnail, image_url, is_gif, duration, extras_json, first_seen, last_seen,
    }),
  );
  await tx`INSERT INTO ${tx(schema)}.urls ${tx(rows)}`;
  if (!withFold) return;
  await tx`
    UPDATE ${tx(schema)}.urls u SET search_fold = to_tsvector('simple', f.text)
    FROM unnest(${pages.map((p) => p.id)}::bigint[], ${pages.map(foldSource)}::text[]) AS f(id, text)
    WHERE u.id = f.id
  `;
};

export const packedIds = async (
  tx: TransactionSql,
  schema: string,
  urlNorms: string[],
): Promise<Map<string, number>> => {
  const keys = new Map([...new Set(urlNorms)].map((norm) => [urlKey(norm), norm]));
  const rows = await tx<{ id: string; key: string }[]>`
    SELECT id, replace(url_key::text, '-', '') AS key FROM ${tx(schema)}.pages
    WHERE url_key = ANY(${[...keys.keys()]}::uuid[])
  `;
  return new Map(rows.map((r) => [keys.get(r.key)!, Number(r.id)]));
};

export const thawChanged = async (
  tx: TransactionSql,
  schema: string,
  rows: IndexRow[],
  now: number,
  withFold: boolean,
): Promise<Map<string, OpenPage>> => {
  const keys = [...new Set(rows.map((r) => urlKey(r.url_norm)))];
  const packed = await tx<PackedRow[]>`
    SELECT id, first_seen, last_seen, data AS packed FROM ${tx(schema)}.pages WHERE url_key = ANY(${keys}::uuid[])
  `;
  if (packed.length === 0) return new Map();
  const unchanged = new Map((await openPages(tx, schema, packed)).map((p) => [p.url_norm, p]));
  const changed = new Map<string, OpenPage>();
  for (const row of rows) {
    const page = unchanged.get(row.url_norm);
    if (!page || !changesPage(page, row, now)) continue;
    changed.set(row.url_norm, page);
    unchanged.delete(row.url_norm);
  }
  const thawed = [...changed.values()];
  if (thawed.length > 0) {
    await tx`DELETE FROM ${tx(schema)}.pages WHERE id = ANY(${thawed.map((p) => p.id)}::bigint[])`;
    await insertPlain(tx, schema, thawed, withFold);
  }
  return unchanged;
};
