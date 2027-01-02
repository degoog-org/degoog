import type { TransactionSql } from "postgres";
import type { PgSql } from "./statements";
import { ensurePageTables } from "./page-schema";
import { TYPICAL_LENGTH } from "../../words/page-words";

export const blockTable = (id: number): string => `words_${id}_block`;
export const ownTable = (id: number): string => `words_${id}_own`;

const _createWordTables = async (tx: TransactionSql, schema: string): Promise<void> => {
  const [{ present }] = await tx<{ present: number }[]>`
    SELECT count(*)::int AS present FROM pg_tables
    WHERE schemaname = ${schema} AND tablename IN ('word_state', 'word_segments', 'word_fresh')
  `;
  if (present === 3) return;
  await tx`
    CREATE TABLE IF NOT EXISTS ${tx(schema)}.word_state (
      id INT PRIMARY KEY CHECK (id = 1),
      ready BOOLEAN NOT NULL,
      build_asked BIGINT NOT NULL DEFAULT 0,
      born UUID NOT NULL DEFAULT md5(random()::text || clock_timestamp()::text)::uuid,
      generation BIGINT NOT NULL DEFAULT 1,
      typical_length FLOAT8 NOT NULL
    )
  `;
  await tx`
    CREATE TABLE IF NOT EXISTS ${tx(schema)}.word_segments (
      id BIGINT PRIMARY KEY,
      pages BIGINT NOT NULL,
      max_page BIGINT NOT NULL,
      common TEXT NOT NULL,
      retired_at BIGINT
    )
  `;
  await tx`
    CREATE TABLE IF NOT EXISTS ${tx(schema)}.word_fresh (
      word TEXT COLLATE "C" NOT NULL,
      score SMALLINT NOT NULL,
      page BIGINT NOT NULL,
      generation BIGINT NOT NULL
    )
  `;
  await tx`
    CREATE INDEX IF NOT EXISTS word_fresh_lookup
    ON ${tx(schema)}.word_fresh (word, score DESC, page, generation)
  `;
};

export const ensureWordTables = async (sql: PgSql, schema: string): Promise<void> => {
  await ensurePageTables(sql, schema);
  await sql.begin(async (tx) => {
    await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`degoog-word-tables:${schema}`}, 0))`;
    await _createWordTables(tx, schema);
    await tx`
      INSERT INTO ${tx(schema)}.word_state (id, ready, typical_length)
      SELECT 1, NOT EXISTS (SELECT 1 FROM ${tx(schema)}.urls) AND NOT EXISTS (SELECT 1 FROM ${tx(schema)}.pages), ${TYPICAL_LENGTH}
      ON CONFLICT (id) DO NOTHING
    `;
    await tx`
      UPDATE ${tx(schema)}.word_state
      SET build_asked = build_asked + 1, ready = EXISTS (SELECT 1 FROM ${tx(schema)}.pages)
      WHERE id = 1 AND ready AND build_asked = 0
        AND GREATEST((SELECT max(id) FROM ${tx(schema)}.urls), (SELECT max(id) FROM ${tx(schema)}.pages), 0) > GREATEST(
          COALESCE((SELECT max(max_page) FROM ${tx(schema)}.word_segments), 0),
          COALESCE((SELECT max(page) FROM ${tx(schema)}.word_fresh WHERE word = ''), 0)
        )
    `;
  });
};
