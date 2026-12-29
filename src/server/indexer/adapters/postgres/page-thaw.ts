import type { TransactionSql } from "postgres";
import type { IndexRow } from "../../recorders/default";
import { urlKey, type SavedPage } from "../../pages/pack";
import { blankPage, changesPage, mergeTwin, newPage, type OpenPage } from "../../pages/touch";
import { pgShelf } from "./page-schema";
import { stripAccents } from "../../shared/terms";

export interface PackedRow {
  id: string;
  first_seen: string;
  last_seen: string;
  packed: Uint8Array;
  key?: string;
}

export const foldSource = (row: { title: string; snippet: string; url: string }): string =>
  stripAccents(`${row.title ?? ""} ${row.snippet ?? ""} ${row.url ?? ""}`);

export const openPages = async (
  tx: TransactionSql,
  schema: string,
  rows: PackedRow[],
  seen: SavedPage[] = [],
): Promise<OpenPage[]> => {
  const opened = await pgShelf(tx, schema).openWhole<Omit<PackedRow, "packed">>(rows);
  const pages = opened.map((r) => newPage(Number(r.id), r, Number(r.first_seen), Number(r.last_seen)));
  if (pages.length === rows.length || seen.length === 0) return pages;
  const read = new Set(pages.map((p) => p.id));
  const byKey = new Map(seen.map((row) => [urlKey(row.url_norm), row]));
  for (const { id, key, first_seen, last_seen } of rows) {
    const row = byKey.get(key ?? "");
    if (row && !read.has(Number(id))) pages.push(blankPage(Number(id), row, Number(first_seen), Number(last_seen)));
  }
  return pages;
};

export const insertPlain = async (
  tx: TransactionSql,
  schema: string,
  pages: OpenPage[],
  withFold: boolean,
): Promise<void> => {
  if (pages.length === 0) return;
  const text = (pick: (page: OpenPage) => string | null) =>
    tx`${pages.map((page) => pick(page)?.replaceAll("\0", "") ?? null)}::text[]`;
  const whole = (pick: (page: OpenPage) => number | null) => tx`${pages.map(pick)}::bigint[]`;
  await tx`
    INSERT INTO ${tx(schema)}.urls (
      id, url_norm, url, source_engine, title, snippet, thumbnail, image_url, is_gif, duration, extras_json,
      first_seen, last_seen${withFold ? tx`, search_fold` : tx``}
    )
    SELECT id, url_norm, url, source_engine, title, snippet, thumbnail, image_url, is_gif, duration, extras_json,
      first_seen, last_seen${withFold ? tx`, to_tsvector('simple', fold)` : tx``}
    FROM unnest(
      ${whole((p) => p.id)}, ${text((p) => p.url_norm)}, ${text((p) => p.url)}, ${text((p) => p.source_engine)},
      ${text((p) => p.title)}, ${text((p) => p.snippet)}, ${text((p) => p.thumbnail)}, ${text((p) => p.image_url)},
      ${whole((p) => p.is_gif)}, ${text((p) => p.duration)}, ${text((p) => p.extras_json)},
      ${whole((p) => p.first_seen)}, ${whole((p) => p.last_seen)}, ${text((p) => (withFold ? foldSource(p) : ""))}
    ) AS f(id, url_norm, url, source_engine, title, snippet, thumbnail, image_url, is_gif, duration, extras_json,
      first_seen, last_seen, fold)
  `;
};

const _joinHits = async (tx: TransactionSql, schema: string, from: number, into: number): Promise<void> => {
  const hits = tx`${tx(schema)}.query_hits`;
  await tx`
    UPDATE ${hits} k SET
      pos_sum = k.pos_sum + o.pos_sum, hit_count = k.hit_count + o.hit_count,
      best_position = LEAST(k.best_position, o.best_position),
      first_seen = LEAST(k.first_seen, o.first_seen), last_seen = GREATEST(k.last_seen, o.last_seen),
      sources_json = COALESCE(k.sources_json, o.sources_json),
      filters_json = COALESCE(k.filters_json, o.filters_json),
      meta_json = COALESCE(k.meta_json, o.meta_json)
    FROM ${hits} o
    WHERE k.url_id = ${into} AND o.url_id = ${from}
      AND o.query_norm = k.query_norm AND o.engine_type = k.engine_type
  `;
  await tx`
    DELETE FROM ${hits} o USING ${hits} k
    WHERE k.url_id = ${into} AND o.url_id = ${from}
      AND o.query_norm = k.query_norm AND o.engine_type = k.engine_type
  `;
  await tx`UPDATE ${hits} SET url_id = ${into} WHERE url_id = ${from}`;
};

export const mergeTwins = async (
  tx: TransactionSql,
  schema: string,
  packed: OpenPage[],
  withFold: boolean,
): Promise<OpenPage[]> => {
  if (packed.length === 0) return packed;
  const rows = await tx<OpenPage[]>`
    SELECT id, url_norm, url, source_engine, title, snippet, thumbnail, image_url, is_gif, duration, extras_json,
           first_seen, last_seen
    FROM ${tx(schema)}.urls WHERE url_norm = ANY(${packed.map((p) => p.url_norm)}::text[])
  `;
  if (rows.length === 0) return packed;
  const twins = new Map(
    rows.map((r) => [
      r.url_norm,
      { ...r, id: Number(r.id), first_seen: Number(r.first_seen), last_seen: Number(r.last_seen) },
    ]),
  );
  for (const page of packed) {
    const plain = twins.get(page.url_norm);
    if (!plain) continue;
    const { title, snippet, thumbnail, image_url, is_gif, duration, extras_json, first_seen, last_seen } =
      mergeTwin(page, plain);
    await tx`
      UPDATE ${tx(schema)}.urls SET ${tx({
        title, snippet, thumbnail, image_url, is_gif, duration, extras_json, first_seen, last_seen,
      })}${withFold ? tx`, search_fold = to_tsvector('simple', ${foldSource({ title, snippet, url: plain.url })})` : tx``}
      WHERE id = ${plain.id}
    `;
    await _joinHits(tx, schema, page.id, plain.id);
    await tx`DELETE FROM ${tx(schema)}.pages WHERE id = ${page.id}`;
  }
  return packed.filter((p) => !twins.has(p.url_norm));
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

export const packedPages = async (
  tx: TransactionSql,
  schema: string,
  rows: IndexRow[],
  withFold: boolean,
): Promise<Map<string, OpenPage>> => {
  const keys = [...new Set(rows.map((r) => urlKey(r.url_norm)))];
  const packed = await tx<PackedRow[]>`
    SELECT id, first_seen, last_seen, data AS packed, replace(url_key::text, '-', '') AS key
    FROM ${tx(schema)}.pages WHERE url_key = ANY(${keys}::uuid[])
  `;
  if (packed.length === 0) return new Map();
  const alone = await mergeTwins(tx, schema, await openPages(tx, schema, packed, rows), withFold);
  return new Map(alone.map((p) => [p.url_norm, p]));
};

export const thawChanged = async (
  tx: TransactionSql,
  schema: string,
  rows: IndexRow[],
  now: number,
  withFold: boolean,
): Promise<Map<string, OpenPage>> => {
  const unchanged = await packedPages(tx, schema, rows, withFold);
  const changed = new Map<string, OpenPage>();
  for (const row of rows) {
    const page = unchanged.get(row.url_norm);
    if (!page || !changesPage(page, row, now)) continue;
    changed.set(row.url_norm, page);
    unchanged.delete(row.url_norm);
  }
  const thawed = [...changed.values()];
  if (thawed.length > 0) {
    const taken = await tx<{ id: string }[]>`
      DELETE FROM ${tx(schema)}.pages WHERE id = ANY(${thawed.map((p) => p.id)}::bigint[]) RETURNING id
    `;
    const mine = new Set(taken.map((r) => Number(r.id)));
    await insertPlain(tx, schema, thawed.filter((p) => mine.has(p.id)), withFold);
  }
  return unchanged;
};
