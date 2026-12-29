import type { UrlRow } from "../../types/adapter";
import { leasePgPool, type PgConnectionInput, type PgPoolLease } from "../../db/pg-pool";
import type { DictionaryShelf } from "../../pages/shelf";
import { pgShelf } from "./page-schema";
import { matchWords } from "../../words/search";
import { holdsText, type ScanRequest } from "../../pages/scan";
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

export type PgRequest = WordsRequest | ScanRequest;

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

  private async _scan({ needle, after, upTo }: ScanRequest): Promise<number[]> {
    const sql = this._lease.sql;
    const term = `%${escapeLike(needle)}%`;
    const found: number[] = [];
    for (let from = after; from < upTo; from += ROWS_PER_LOOK) {
      const last = Math.min(upTo, from + ROWS_PER_LOOK);
      const plain = await sql<{ id: string }[]>`
        SELECT id FROM ${sql(this._schema)}.urls
        WHERE id > ${from} AND id <= ${last}
          AND (lower(url) LIKE ${term} ESCAPE '\\' OR lower(title) LIKE ${term} ESCAPE '\\')
      `;
      for (const { id } of plain) found.push(Number(id));
      const rows = await sql<{ id: string; packed: Uint8Array }[]>`
        SELECT id, data AS packed FROM ${sql(this._schema)}.pages
        WHERE id > ${from} AND id <= ${last}
      `;
      await this._shelf.scan([...rows], ({ id }, page) => {
        if (holdsText(page, needle)) found.push(Number(id));
      });
    }
    return found;
  }

  async read(request: PgRequest): Promise<UrlRow[] | number[] | null> {
    return request.op === "scan" ? this._scan(request) : this._byWords(request);
  }
}
