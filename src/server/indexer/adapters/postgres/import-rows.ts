import type { TransactionSql } from "postgres";
import { newPage } from "../../pages/touch";
import { canPack, holdsPages, insertPacked, learnFrom, nextIds } from "./page-save";
import type { PgSql } from "./statements";
import { foldSource, packedIds } from "./page-thaw";
import { holdPagesStill } from "./page-schema";
import type { ExportRow } from "../../types/adapter";
import { markForBuild } from "./word-upkeep";
import { rankFields } from "../../shared/rank-fields";

const IMPORT_BATCH_SIZE = 500;

const _addPacked = async (
  tx: TransactionSql,
  schema: string,
  batch: ExportRow[],
  packed: Map<string, number>,
): Promise<number> => {
  const plain = await tx<{ url_norm: string }[]>`
    SELECT url_norm FROM ${tx(schema)}.urls WHERE url_norm = ANY(${batch.map((r) => r.url_norm)}::text[])
  `;
  const saved = new Set([...packed.keys(), ...plain.map((r) => r.url_norm)]);
  const fresh = new Map(batch.filter((r) => !saved.has(r.url_norm)).toReversed().map((r) => [r.url_norm, r]));
  const ids = await nextIds(tx, schema, fresh.size);
  const pages = [...fresh.values()].map((row, i) => newPage(ids[i], row, row.first_seen, row.last_seen));
  await insertPacked(tx, schema, pages, await learnFrom(tx, schema, pages));
  for (const page of pages) packed.set(page.url_norm, page.id);
  return pages.length;
};

export const importPgRows = async (
  sql: PgSql,
  schema: string,
  type: string,
  rows: ExportRow[],
  withFold = false,
  isPacking = false,
): Promise<{ urls: number; hits: number }> => {
  let urlsInserted = 0;
  let hitsInserted = 0;

  for (let i = 0; i < rows.length; i += IMPORT_BATCH_SIZE) {
    const batch = rows.slice(i, i + IMPORT_BATCH_SIZE);
    const before = urlsInserted;
    await sql.begin(async (tx) => {
      const packs = isPacking && (await canPack(tx, schema)) && (await holdsPages(tx, schema));
      await holdPagesStill(tx, schema);
      const packed = await packedIds(tx, schema, batch.map((r) => r.url_norm));
      if (packs) {
        const added = await _addPacked(tx, schema, batch, packed);
        urlsInserted += added;
      }
      for (const row of batch) {
        const packedId = packed.get(row.url_norm);
        const urlRows = packedId ? [] : await tx<{ id: number }[]>`
          INSERT INTO ${tx(schema)}.urls (
            url_norm, url, source_engine, title, snippet,
            thumbnail, image_url, is_gif, duration, extras_json,
            first_seen, last_seen${withFold ? tx`, search_fold` : tx``}
          ) VALUES (
            ${row.url_norm}, ${row.url}, ${row.source_engine}, ${row.title}, ${row.snippet},
            ${row.thumbnail}, ${row.image_url}, ${row.is_gif}, ${row.duration}, ${row.extras_json},
            ${row.first_seen}, ${row.last_seen}${withFold ? tx`, to_tsvector('simple', ${foldSource(row)})` : tx``}
          )
          ON CONFLICT (url_norm) DO NOTHING
          RETURNING id
        `;
        if (urlRows.length > 0) urlsInserted++;

        const [existingUrl] = packedId
          ? [{ id: packedId }]
          : urlRows.length > 0
            ? urlRows
            : await tx<
                { id: number }[]
              >`SELECT id FROM ${tx(schema)}.urls WHERE url_norm = ${row.url_norm}`;

        if (!existingUrl) continue;

        const rank = rankFields(row);
        const hitRows = await tx<{ id: number }[]>`
          INSERT INTO ${tx(schema)}.query_hits
            (query_norm, engine_type, url_id, best_position, pos_sum, hit_count,
             sources_json, filters_json, meta_json, first_seen, last_seen)
          VALUES
            (${row.query_norm}, ${type}, ${existingUrl.id}, ${rank.best_position}, ${rank.pos_sum}, ${rank.hit_count},
             ${rank.sources_json}, ${rank.filters_json}, ${rank.meta_json}, ${row.first_seen}, ${row.last_seen})
          ON CONFLICT (query_norm, engine_type, url_id) DO NOTHING
          RETURNING id
        `;
        if (hitRows.length > 0) hitsInserted++;
      }
      if (urlsInserted > before) await markForBuild(tx, schema);
    });
  }

  return { urls: urlsInserted, hits: hitsInserted };
};
