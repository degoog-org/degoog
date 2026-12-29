import type { TransactionSql } from "postgres";
import { growDictionary, newDictionaryId, packPage, urlKey, type Dictionary, type SavedPage } from "../../pages/pack";
import type { OpenPage } from "../../pages/touch";
import type { PgSql } from "./statements";

type Runner = PgSql | TransactionSql;

export const bestDictionary = async (sql: Runner, schema: string): Promise<Dictionary | null> => {
  const [best] = await sql<{ id: string; bytes: Uint8Array }[]>`
    SELECT id, bytes FROM ${sql(schema)}.page_dictionaries ORDER BY length(bytes) DESC LIMIT 1
  `;
  return best ? { id: Number(best.id), bytes: best.bytes } : null;
};

export const saveDictionary = async (sql: Runner, schema: string, bytes: Uint8Array): Promise<Dictionary> => {
  const dictionary = { id: newDictionaryId(), bytes };
  await sql`
    INSERT INTO ${sql(schema)}.page_dictionaries (id, bytes) VALUES (${dictionary.id}, ${Buffer.from(bytes)})
  `;
  return dictionary;
};

export const learnFrom = async (tx: TransactionSql, schema: string, rows: SavedPage[]): Promise<Dictionary | null> => {
  const best = await bestDictionary(tx, schema);
  const grown = growDictionary(best?.bytes, rows);
  return grown ? saveDictionary(tx, schema, grown) : best;
};

export const canPack = async (tx: TransactionSql, schema: string): Promise<boolean> => {
  await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`degoog-page-save:${schema}`}, 0))`;
  const [state] = await tx<{ can: boolean }[]>`
    SELECT ready AND NOT EXISTS (
      SELECT 1 FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE n.nspname = ${schema} AND t.relname = 'query_hits' AND c.contype = 'f'
    ) AS can
    FROM ${tx(schema)}.word_state WHERE id = 1 FOR SHARE
  `;
  return state?.can ?? false;
};

export const holdsPages = async (tx: TransactionSql, schema: string): Promise<boolean> => {
  const [found] = await tx<{ found: boolean }[]>`SELECT EXISTS (SELECT 1 FROM ${tx(schema)}.pages) AS found`;
  return found.found;
};

export const nextIds = async (tx: TransactionSql, schema: string, count: number): Promise<number[]> => {
  if (count === 0) return [];
  const rows = await tx<{ id: string }[]>`
    SELECT nextval(pg_get_serial_sequence(${`"${schema}".urls`}, 'id')) AS id FROM generate_series(1, ${count}::int)
  `;
  return rows.map((r) => Number(r.id));
};

export const insertPacked = async (
  tx: TransactionSql,
  schema: string,
  pages: OpenPage[],
  dictionary: Dictionary | null,
): Promise<void> => {
  if (pages.length === 0) return;
  await tx`
    INSERT INTO ${tx(schema)}.pages (id, url_key, first_seen, last_seen, data)
    SELECT id, key::uuid, first_seen, last_seen, decode(data, 'hex')
    FROM unnest(
      ${pages.map((p) => Number(p.id))}::bigint[], ${pages.map((p) => urlKey(p.url_norm))}::text[],
      ${pages.map((p) => Number(p.first_seen))}::bigint[], ${pages.map((p) => Number(p.last_seen))}::bigint[],
      ${pages.map((p) => packPage(p, dictionary).toString("hex"))}::text[]
    ) AS f(id, key, first_seen, last_seen, data)
  `;
};

export const rewritePacked = async (
  tx: TransactionSql,
  schema: string,
  pages: OpenPage[],
  dictionary: Dictionary | null,
): Promise<void> => {
  if (pages.length === 0) return;
  await tx`DELETE FROM ${tx(schema)}.pages WHERE id = ANY(${pages.map((p) => p.id)}::bigint[])`;
  await insertPacked(tx, schema, pages, dictionary);
};
