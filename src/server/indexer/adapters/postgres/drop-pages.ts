import type { TransactionSql } from "postgres";

export const dropUnusedPages = async (tx: TransactionSql, schema: string, ids: number[]): Promise<void> => {
  if (ids.length === 0) return;
  for (const table of ["urls", "pages"]) {
    await tx`
      DELETE FROM ${tx(schema)}.${tx(table)} u
      WHERE u.id = ANY(${ids}::bigint[])
        AND NOT EXISTS (SELECT 1 FROM ${tx(schema)}.query_hits h WHERE h.url_id = u.id)
    `;
  }
};

export const dropOldestPages = async (tx: TransactionSql, schema: string, limit: number): Promise<number> => {
  const doomed = await tx<{ id: string }[]>`
    SELECT id FROM (
      (SELECT id, last_seen FROM ${tx(schema)}.urls ORDER BY last_seen, id LIMIT ${limit})
      UNION ALL
      (SELECT id, last_seen FROM ${tx(schema)}.pages ORDER BY last_seen, id LIMIT ${limit})
    ) oldest ORDER BY last_seen, id LIMIT ${limit}
  `;
  const ids = doomed.map((r) => Number(r.id));
  if (ids.length === 0) return 0;
  await tx`DELETE FROM ${tx(schema)}.query_hits WHERE url_id = ANY(${ids}::bigint[])`;
  await dropUnusedPages(tx, schema, ids);
  return ids.length;
};
