import type { TransactionSql } from "postgres";
import type { PgSql } from "./statements";
import { DictionaryShelf } from "../../pages/shelf";

type Runner = PgSql | TransactionSql;

export const ensurePageTables = async (sql: PgSql, schema: string): Promise<void> => {
  const [{ present }] = await sql<{ present: number }[]>`
    SELECT count(*)::int AS present FROM pg_tables
    WHERE schemaname = ${schema} AND tablename IN ('pages', 'page_dictionaries')
  `;
  if (present === 2) return;
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`degoog-page-tables:${schema}`}, 0))`;
    await tx`
      CREATE TABLE IF NOT EXISTS ${tx(schema)}.page_dictionaries (id SMALLINT PRIMARY KEY, bytes BYTEA NOT NULL)
    `;
    await tx`
      CREATE TABLE IF NOT EXISTS ${tx(schema)}.pages (
        id BIGINT PRIMARY KEY,
        url_key UUID NOT NULL UNIQUE,
        first_seen BIGINT NOT NULL,
        last_seen BIGINT NOT NULL,
        data BYTEA NOT NULL
      )
    `;
    await tx`ALTER TABLE ${tx(schema)}.pages ALTER data SET STORAGE EXTERNAL`;
    await tx`CREATE INDEX IF NOT EXISTS pages_last_seen ON ${tx(schema)}.pages (last_seen)`;
  });
};

export const pgShelf = (sql: Runner, schema: string): DictionaryShelf =>
  new DictionaryShelf(async () => [
    ...(await sql<{ id: number; bytes: Uint8Array }[]>`SELECT id, bytes FROM ${sql(schema)}.page_dictionaries`),
  ]);

export const holdPagesStill = async (tx: TransactionSql, schema: string): Promise<void> => {
  await tx`SELECT 1 FROM ${tx(schema)}.word_state WHERE id = 1 FOR SHARE`;
};
