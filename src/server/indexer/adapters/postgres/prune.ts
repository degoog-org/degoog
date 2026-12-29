import type postgres from "postgres";
import { dropOldestPages, dropUnusedPages } from "./drop-pages";
import { holdPagesStill } from "./page-schema";
import type { IndexerConfig } from "../../types/config";

const BATCH_SIZE = 1000;

export const runPgPrune = async (
  sql: ReturnType<typeof postgres>,
  schema: string,
  cfg: IndexerConfig,
): Promise<void> => {
  const countHits = async (): Promise<number> => {
    const [row] = await sql<{ c: string }[]>`
      SELECT COUNT(*)::bigint AS c
      FROM ${sql(schema)}.query_hits
    `;
    return Number(row?.c ?? 0);
  };

  const countUrls = async (): Promise<number> => {
    const [row] = await sql<{ c: string }[]>`
      SELECT (SELECT COUNT(*) FROM ${sql(schema)}.urls) + (SELECT COUNT(*) FROM ${sql(schema)}.pages) AS c
    `;
    return Number(row?.c ?? 0);
  };

  const deleteOldHitsBatch = async (cutoff: number): Promise<number> => {
    return await sql.begin(async (tx) => {
      await holdPagesStill(tx, schema);
      const deletedHits = await tx<{ url_id: number }[]>`
        DELETE FROM ${tx(schema)}.query_hits
        WHERE id IN (
          SELECT id
          FROM ${tx(schema)}.query_hits
          WHERE last_seen < ${cutoff}
          ORDER BY last_seen ASC, id ASC
          LIMIT ${BATCH_SIZE}
        )
        RETURNING url_id
      `;

      const urlIds = [...new Set(deletedHits.map((row) => row.url_id))];

      if (urlIds.length > 0) {
        await dropUnusedPages(tx, schema, urlIds);
      }

      return deletedHits.length;
    });
  };

  const deleteOldHitsBatchByCount = async (limit: number): Promise<number> => {
    return await sql.begin(async (tx) => {
      await holdPagesStill(tx, schema);
      const deletedHits = await tx<{ url_id: number }[]>`
        DELETE FROM ${tx(schema)}.query_hits
        WHERE id IN (
          SELECT id
          FROM ${tx(schema)}.query_hits
          ORDER BY last_seen ASC, id ASC
          LIMIT ${limit}
        )
        RETURNING url_id
      `;

      const urlIds = [...new Set(deletedHits.map((row) => row.url_id))];

      if (urlIds.length > 0) {
        await dropUnusedPages(tx, schema, urlIds);
      }

      return deletedHits.length;
    });
  };

  const deleteOldUrlsBatch = async (limit: number): Promise<number> =>
    sql.begin(async (tx) => {
      await holdPagesStill(tx, schema);
      return dropOldestPages(tx, schema, limit);
    }) as Promise<number>;

  if (cfg.maxAgeDays > 0) {
    const cutoff = Date.now() - cfg.maxAgeDays * 86_400_000;

    while (true) {
      const deleted = await deleteOldHitsBatch(cutoff);
      if (deleted === 0) break;
      if (deleted < BATCH_SIZE) break;
    }
  }

  if (!cfg.pruneEnabled) return;

  if (cfg.maxHits > 0) {
    let remainingHits = await countHits();

    while (remainingHits > cfg.maxHits) {
      const toDelete = Math.min(BATCH_SIZE, remainingHits - cfg.maxHits);
      const deleted = await deleteOldHitsBatchByCount(toDelete);
      if (deleted === 0) break;
      remainingHits -= deleted;
    }
  }

  if (cfg.maxUrls > 0) {
    let remainingUrls = await countUrls();

    while (remainingUrls > cfg.maxUrls) {
      const toDelete = Math.min(BATCH_SIZE, remainingUrls - cfg.maxUrls);
      const deleted = await deleteOldUrlsBatch(toDelete);
      if (deleted === 0) break;
      remainingUrls -= deleted;
    }
  }
};
