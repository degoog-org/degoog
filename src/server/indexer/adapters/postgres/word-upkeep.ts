import { FRESH_PAGES_LIMIT, holdsTooMany } from "../../words/job";
import type { PgSql } from "./statements";

const SIZE_CHECK_MS = 60 * 60_000;

export const markForBuild = async (sql: PgSql, schema: string): Promise<void> => {
  await sql`
    UPDATE ${sql(schema)}.word_state
    SET needs_build = true,
      ready = ready AND EXISTS (SELECT 1 FROM ${sql(schema)}.word_segments WHERE retired_at IS NULL)
    WHERE id = 1 AND NOT needs_build
  `;
};

export const wordsNeedWork = async (
  sql: PgSql,
  schema: string,
  sizeChecked: Map<string, number>,
): Promise<boolean> => {
  const [state] = await sql<{ ready: boolean; needs_build: boolean; pages: string }[]>`
    SELECT ready, needs_build,
      (SELECT count(*) FROM ${sql(schema)}.word_fresh WHERE word = '') AS pages
    FROM ${sql(schema)}.word_state WHERE id = 1
  `;
  if (!state) return false;
  if (!state.ready || state.needs_build || Number(state.pages) >= FRESH_PAGES_LIMIT) return true;
  if (Date.now() - (sizeChecked.get(schema) ?? 0) < SIZE_CHECK_MS) return false;
  sizeChecked.set(schema, Date.now());
  const rows = await sql<{ pages: string }[]>`
    SELECT pages FROM ${sql(schema)}.word_segments WHERE retired_at IS NULL
  `;
  if (rows.length === 0) return false;
  const [{ saved }] = await sql<{ saved: string }[]>`SELECT count(*) AS saved FROM ${sql(schema)}.urls`;
  if (!holdsTooMany({ segments: rows.map((r) => ({ pages: Number(r.pages) })) }, Number(saved))) return false;
  await markForBuild(sql, schema);
  return true;
};
