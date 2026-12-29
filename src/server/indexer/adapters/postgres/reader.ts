import type { UrlRow } from "../../types/adapter";
import { leasePgPool, type PgConnectionInput, type PgPoolLease } from "../../db/pg-pool";
import type { DictionaryShelf } from "../../pages/shelf";
import { pgShelf } from "./page-schema";
import { matchWords } from "../../words/search";
import { findEmbedded, type EmbeddedRequest, type PackedPages } from "../../pages/embedded";
import { holdsText, type CheckRequest, type PickRequest, type ScanRequest } from "../../pages/scan";
import { PageSet } from "../../pages/page-set";
import { escapeLike } from "../../shared/terms";
import { selectByIds } from "./statements";
import { PgWordStore } from "./word-store";

const CONNECTIONS_PER_WORKER = 2;

export interface WordsRequest {
  op: "words";
  query: string;
  depth: number;
  minHeld: number;
}

export type PgRequest = WordsRequest | ScanRequest | CheckRequest | PickRequest | EmbeddedRequest;

const ROWS_PER_LOOK = 5_000;

export class PgReader {
  private readonly _lease: PgPoolLease;
  private readonly _words: PgWordStore;
  private readonly _shelf: DictionaryShelf;

  constructor(
    connection: PgConnectionInput,
    private readonly _schema: string,
  ) {
    this._lease = leasePgPool(connection, CONNECTIONS_PER_WORKER);
    this._shelf = pgShelf(this._lease.sql, _schema);
    this._words = new PgWordStore(this._lease.sql, _schema, this._shelf);
  }

  close(): Promise<void> {
    return this._lease.release();
  }

  private async _byWords({ query, depth, minHeld }: WordsRequest): Promise<UrlRow[] | null> {
    const ids = await matchWords(this._words, query, { depth, minHeld });
    return ids && selectByIds(this._lease.sql, this._shelf, this._schema, ids);
  }

  private async _holding(needle: string, among: ReturnType<PgPoolLease["sql"]>): Promise<number[]> {
    const sql = this._lease.sql;
    const term = `%${escapeLike(needle)}%`;
    const plain = await sql<{ id: string }[]>`
      SELECT id FROM ${sql(this._schema)}.urls
      WHERE ${among} AND (lower(url) LIKE ${term} ESCAPE '\\' OR lower(title) LIKE ${term} ESCAPE '\\')
    `;
    const found = plain.map(({ id }) => Number(id));
    const rows = await sql<{ id: string; packed: Uint8Array }[]>`
      SELECT id, data AS packed FROM ${sql(this._schema)}.pages WHERE ${among}
    `;
    await this._shelf.scan([...rows], ({ id }, page) => {
      if (holdsText(page, needle)) found.push(Number(id));
    });
    return found;
  }

  private async _scan({ needle, after, upTo }: ScanRequest): Promise<number[]> {
    const sql = this._lease.sql;
    const found: number[] = [];
    for (let from = after; from < upTo; from += ROWS_PER_LOOK) {
      const last = Math.min(upTo, from + ROWS_PER_LOOK);
      found.push(...(await this._holding(needle, sql`id > ${from} AND id <= ${last}`)));
    }
    return found;
  }

  private async _pick({ piece, lastId, ...spot }: PickRequest): Promise<Uint8Array | null> {
    const picked = PageSet.upTo(lastId);
    const isWhole = await this._words.holders(piece, spot, (page) => picked.add(page));
    return isWhole ? picked.bits : null;
  }

  private _packedPages(): PackedPages {
    const sql = this._lease.sql;
    return {
      newest: async (before, limit) =>
        (
          await sql<{ id: string; packed: Uint8Array }[]>`
            SELECT id, data AS packed FROM ${sql(this._schema)}.pages WHERE id < ${before} ORDER BY id DESC LIMIT ${limit}
          `
        ).map(({ id, packed }) => ({ id: Number(id), packed })),
      withOtherQuery: async (ids, type, query) =>
        new Set(
          (
            await sql<{ id: string }[]>`
              SELECT DISTINCT url_id AS id FROM ${sql(this._schema)}.query_hits
              WHERE url_id = ANY(${ids}::bigint[]) AND engine_type = ${type} AND query_norm != ${query}
            `
          ).map(({ id }) => Number(id)),
        ),
    };
  }

  async read(request: PgRequest): Promise<UrlRow[] | number[] | Uint8Array | null> {
    if (request.op === "embedded") return findEmbedded(this._packedPages(), this._shelf, request);
    if (request.op === "pick") return this._pick(request);
    if (request.op === "check") return this._holding(request.needle, this._lease.sql`id = ANY(${request.ids}::bigint[])`);
    return request.op === "scan" ? this._scan(request) : this._byWords(request);
  }
}
