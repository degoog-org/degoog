import { FRESH_PAGES_LIMIT, isOutOfStep } from "../../words/job";
import { RETIRED_GRACE_MS } from "../../words/types";
import type { TransactionSql } from "postgres";
import type { PgSql } from "./statements";

const SIZE_CHECK_MS = 60 * 60_000;

export const markForBuild = async (
  sql: PgSql | TransactionSql,
  schema: string,
  everyPageListed = false,
): Promise<void> => {
  await sql`
    UPDATE ${sql(schema)}.word_state
    SET build_asked = build_asked + 1, ready = ready AND (${everyPageListed} OR EXISTS (SELECT 1 FROM ${sql(schema)}.pages))
    WHERE id = 1
  `;
};

export const wordsNeedWork = async (
  sql: PgSql,
  schema: string,
  sizeChecked: Map<string, number>,
): Promise<boolean> => {
  const [state] = await sql<{ due: boolean }[]>`
    SELECT NOT ready OR build_asked > 0
      OR (SELECT count(*) FROM ${sql(schema)}.word_fresh WHERE word = '') >= ${FRESH_PAGES_LIMIT}
      OR EXISTS (
        SELECT 1 FROM ${sql(schema)}.word_segments WHERE retired_at < ${Date.now() - RETIRED_GRACE_MS}
      ) AS due
    FROM ${sql(schema)}.word_state WHERE id = 1
  `;
  if (!state) return false;
  if (state.due) return true;
  if (Date.now() - (sizeChecked.get(schema) ?? 0) < SIZE_CHECK_MS) return false;
  sizeChecked.set(schema, Date.now());
  const [counts] = await sql<{ listed: string; fresh: string; saved: string }[]>`
    SELECT
      (SELECT COALESCE(sum(pages), 0) FROM ${sql(schema)}.word_segments WHERE retired_at IS NULL) AS listed,
      (SELECT count(*) FROM ${sql(schema)}.word_fresh WHERE word = '') AS fresh,
      (SELECT count(*) FROM ${sql(schema)}.urls) + (SELECT count(*) FROM ${sql(schema)}.pages) AS saved
  `;
  const step = { listed: Number(counts.listed), fresh: Number(counts.fresh), saved: Number(counts.saved) };
  if (!isOutOfStep(step)) return false;
  await markForBuild(sql, schema, step.listed + step.fresh >= step.saved);
  return true;
};
