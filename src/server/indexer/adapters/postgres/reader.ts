import type { UrlRow } from "../../types/adapter";
import { leasePgPool, type PgConnectionInput, type PgPoolLease } from "../../db/pg-pool";
import { matchWords } from "../../words/search";
import { selectByIds } from "./statements";
import { PgWordStore } from "./word-store";

const CONNECTIONS_PER_WORKER = 2;

export interface WordsRequest {
  op: "words";
  query: string;
  depth: number;
  minHeld: number;
}

export class PgReader {
  private readonly _lease: PgPoolLease;
  private readonly _words: PgWordStore;

  constructor(
    connection: PgConnectionInput,
    private readonly _schema: string,
  ) {
    this._lease = leasePgPool(connection, CONNECTIONS_PER_WORKER);
    this._words = new PgWordStore(this._lease.sql, _schema);
  }

  close(): Promise<void> {
    return this._lease.release();
  }

  async read({ query, depth, minHeld }: WordsRequest): Promise<UrlRow[] | null> {
    const ids = await matchWords(this._words, query, { depth, minHeld });
    return ids && selectByIds(this._lease.sql, this._schema, ids);
  }
}
