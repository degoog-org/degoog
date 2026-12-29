import type { TransactionSql } from "postgres";
import type { PageMover } from "../../pages/job";
import { makeDictionary, newDictionaryId, packPage, urlKey, type Dictionary, type SavedPage } from "../../pages/pack";
import { ensureFoldColumn, ensureFoldIndex, foldIndexName, isBuildingIndex } from "./maintenance";
import { insertPlain, mergeTwins, openPages, type OpenPage, type PackedRow } from "./page-thaw";
import { PgWarehouse } from "./word-warehouse";

const SAMPLE_PAGES = 400;
const BIG_TABLE_BYTES = 64 * 1024 * 1024;
const LAST_ROWS = 5_000;
const LOCK_TIMEOUT = "2s";
const LOCK_NOT_AVAILABLE = "55P03";
const LOCK_TRIES = 60;
const LOCK_WAIT_MS = 500;

export class PgPageMover extends PgWarehouse implements PageMover {
  private _dictionary: Dictionary | null = null;
  private _withFold = false;
  private _isBig = false;

  async acquire(): Promise<boolean> {
    return !(await isBuildingIndex(this._sql, this._schema)) && super.acquire();
  }

  private async _sample(): Promise<SavedPage[]> {
    const sql = this._sql;
    const [{ first, last }] = await sql<{ first: string | null; last: string | null }[]>`
      SELECT min(id) AS first, max(id) AS last FROM ${sql(this._schema)}.urls
    `;
    if (first === null || last === null) return [];
    const span = Number(last) - Number(first) + 1;
    const ids = Array.from({ length: SAMPLE_PAGES }, () => Number(first) + Math.floor(Math.random() * span));
    return sql<SavedPage[]>`SELECT * FROM ${sql(this._schema)}.urls WHERE id = ANY(${ids}::bigint[])`;
  }

  private async _loadDictionary(): Promise<void> {
    const sql = this._sql;
    const read = () => sql<Dictionary[]>`
      SELECT id, bytes FROM ${sql(this._schema)}.page_dictionaries ORDER BY id DESC LIMIT 1
    `;
    if ((await read()).length === 0) {
      const bytes = makeDictionary(await this._sample());
      if (bytes.length > 0) {
        await sql`
          INSERT INTO ${sql(this._schema)}.page_dictionaries (id, bytes) VALUES (${newDictionaryId()}, ${Buffer.from(bytes)})
        `;
      }
    }
    this._dictionary = (await read())[0] ?? null;
  }

  private async _briefly(change: (tx: TransactionSql) => Promise<void>): Promise<void> {
    for (let tries = 1; ; tries++) {
      try {
        await this._sql.begin(async (tx) => {
          await tx.unsafe(`SET LOCAL lock_timeout = '${LOCK_TIMEOUT}'`);
          await this._hold(tx);
          await change(tx);
        });
        return;
      } catch (err) {
        if ((err as { code?: string }).code !== LOCK_NOT_AVAILABLE || tries === LOCK_TRIES) throw err;
        await Bun.sleep(LOCK_WAIT_MS);
      }
    }
  }

  private async _hold(tx: TransactionSql): Promise<void> {
    await tx`SELECT 1 FROM ${tx(this._schema)}.word_state WHERE id = 1 FOR UPDATE`;
    if (!(await this.stillLocked(tx))) throw new Error("another job took over this index");
  }

  private async _dropSearchIndexes(tx: TransactionSql): Promise<void> {
    for (const name of [`idx_${this._schema}_urls_fts`, foldIndexName(this._schema)]) {
      await tx`DROP INDEX IF EXISTS ${tx(this._schema)}.${tx(name)}`;
    }
  }

  private async _makeSearchIndexes(): Promise<void> {
    const sql = this._sql;
    await sql`
      CREATE INDEX IF NOT EXISTS ${sql(`idx_${this._schema}_urls_fts`)}
      ON ${sql(this._schema)}.urls USING GIN(search_vec)
    `;
    if (this._withFold) await ensureFoldIndex(sql, this._schema);
  }

  private async _dropPageLink(tx: TransactionSql): Promise<void> {
    const links = await tx<{ name: string }[]>`
      SELECT c.conname AS name FROM pg_constraint c
      JOIN pg_class t ON t.oid = c.conrelid JOIN pg_namespace n ON n.oid = t.relnamespace
      WHERE n.nspname = ${this._schema} AND t.relname = 'query_hits' AND c.contype = 'f'
    `;
    for (const { name } of links) {
      await tx`ALTER TABLE ${tx(this._schema)}.query_hits DROP CONSTRAINT IF EXISTS ${tx(name)}`;
    }
  }

  async start(isPacking: boolean): Promise<void> {
    const sql = this._sql;
    this._withFold = await ensureFoldColumn(sql, this._schema);
    const [{ bytes }] = await sql<{ bytes: string }[]>`
      SELECT pg_table_size(c.oid) AS bytes FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
      WHERE n.nspname = ${this._schema} AND c.relname = ${isPacking ? "urls" : "pages"}
    `;
    this._isBig = Number(bytes) > BIG_TABLE_BYTES;
    await this._briefly(async (tx) => {
      await this._dropPageLink(tx);
      if (this._isBig) await this._dropSearchIndexes(tx);
    });
    if (isPacking) await this._loadDictionary();
  }

  private async _joinTwins(tx: TransactionSql, urlNorms: string[]): Promise<boolean> {
    const twins = await tx<PackedRow[]>`
      SELECT id, first_seen, last_seen, data AS packed FROM ${tx(this._schema)}.pages
      WHERE url_key = ANY(${urlNorms.map(urlKey)}::uuid[])
    `;
    if (twins.length === 0) return false;
    await mergeTwins(tx, this._schema, await openPages(tx, this._schema, [...twins]), this._withFold);
    return true;
  }

  private async _pack(tx: TransactionSql, after: number, limit: number): Promise<number[]> {
    const read = () => tx<OpenPage[]>`
      SELECT id, url, url_norm, title, snippet, thumbnail, image_url, is_gif, duration, source_engine,
             extras_json, first_seen, last_seen
      FROM ${tx(this._schema)}.urls WHERE id > ${after} ORDER BY id LIMIT ${limit}
    `;
    let rows = await read();
    if (rows.length === 0) return [];
    if (await this._joinTwins(tx, rows.map((r) => r.url_norm))) rows = await read();
    const ids = rows.map((r) => Number(r.id));
    await tx`
      INSERT INTO ${tx(this._schema)}.pages (id, url_key, first_seen, last_seen, data)
      SELECT id, key::uuid, first_seen, last_seen, decode(data, 'hex')
      FROM unnest(
        ${ids}::bigint[], ${rows.map((r) => urlKey(r.url_norm))}::text[],
        ${rows.map((r) => Number(r.first_seen))}::bigint[], ${rows.map((r) => Number(r.last_seen))}::bigint[],
        ${rows.map((r) => packPage(r, this._dictionary).toString("hex"))}::text[]
      ) AS f(id, key, first_seen, last_seen, data)
    `;
    await tx`DELETE FROM ${tx(this._schema)}.urls WHERE id = ANY(${ids}::bigint[])`;
    return ids;
  }

  private async _unpack(tx: TransactionSql, after: number, limit: number): Promise<number[]> {
    const rows = await tx<PackedRow[]>`
      SELECT id, first_seen, last_seen, data AS packed FROM ${tx(this._schema)}.pages
      WHERE id > ${after} ORDER BY id LIMIT ${limit}
    `;
    if (rows.length === 0) return [];
    const alone = await mergeTwins(tx, this._schema, await openPages(tx, this._schema, [...rows]), this._withFold);
    await insertPlain(tx, this._schema, alone, this._withFold);
    const ids = rows.map((r) => Number(r.id));
    await tx`DELETE FROM ${tx(this._schema)}.pages WHERE id = ANY(${ids}::bigint[])`;
    return ids;
  }

  async move(isPacking: boolean, after: number, limit: number): Promise<{ moved: number; last: number }> {
    const ids = (await this._sql.begin(async (tx) => {
      await this._hold(tx);
      return isPacking ? this._pack(tx, after, limit) : this._unpack(tx, after, limit);
    })) as number[];
    return { moved: ids.length, last: ids[ids.length - 1] ?? after };
  }

  private async _emptyOut(isPacking: boolean): Promise<void> {
    await this._briefly(async (tx) => {
      const table = tx`${tx(this._schema)}.${tx(isPacking ? "urls" : "pages")}`;
      await tx`LOCK TABLE ${table} IN ACCESS EXCLUSIVE MODE`;
      const left = isPacking ? await this._pack(tx, 0, LAST_ROWS) : await this._unpack(tx, 0, LAST_ROWS);
      if (left.length === LAST_ROWS) throw new Error("pages came in faster than they could be moved");
      await tx`TRUNCATE ${table}`;
    });
  }

  async finish(isPacking: boolean): Promise<void> {
    if (this._isBig || !isPacking) await this._emptyOut(isPacking);
    await this._makeSearchIndexes();
  }
}
