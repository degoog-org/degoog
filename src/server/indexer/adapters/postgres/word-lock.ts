import { logger } from "../../../utils/logger";
import type { PgSql } from "./statements";

const DEADLOCK = "40P01";
const LOCK_TRIES = 100;
const LOCK_WAIT_MS = 100;
const MOST_NAME_BYTES = 63;

export const lockName = (schema: string): string => `degoog-words:${schema}`;

export const workerName = (schema: string): string =>
  Buffer.from(lockName(schema)).subarray(0, MOST_NAME_BYTES).toString();

const _drop = (sql: PgSql, schema: string): Promise<boolean> =>
  sql.begin(async (tx) => {
    const [{ got }] = await tx<{ got: boolean }[]>`
      SELECT pg_try_advisory_xact_lock(hashtextextended(${lockName(schema)}, 0)) AS got
    `;
    if (got) await tx`DROP SCHEMA IF EXISTS ${tx(schema)} CASCADE`;
    return got;
  }) as Promise<boolean>;

const _tryDrop = async (sql: PgSql, schema: string): Promise<boolean> => {
  try {
    return await _drop(sql, schema);
  } catch (err) {
    if ((err as { code?: string }).code !== DEADLOCK) throw err;
    logger.debug("indexer", `clearing ${schema} ran into another job, trying again`, err);
    return false;
  }
};

const _stopWorkers = async (sql: PgSql, schema: string): Promise<void> => {
  await sql`
    SELECT pg_terminate_backend(pid) FROM pg_stat_activity
    WHERE datname = current_database() AND usename = current_user
      AND application_name = ${workerName(schema)}
  `;
};

export const dropSchema = async (sql: PgSql, schema: string): Promise<void> => {
  for (let i = 0; i < LOCK_TRIES; i++) {
    if (await _tryDrop(sql, schema)) return;
    await _stopWorkers(sql, schema);
    await Bun.sleep(LOCK_WAIT_MS);
  }
  throw new Error(`the word lists for ${schema} are still being built`);
};
