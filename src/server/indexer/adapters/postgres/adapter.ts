import { CompressionMarks } from "./compression-marks";
import type { IndexerHitRow } from "../../../../shared/indexer";
import type {
  IndexerAdapter,
  UrlRow,
  TypeCounts,
  ExportRow,
} from "../../types/adapter";
import type { IndexRow } from "../../recorders/default";
import type { IndexerConfig } from "../../types/config";
import { safeSlug } from "../../shared/safe-type";
import { logger } from "../../../utils/logger";
import { initPgSchema } from "./schema";
import { buildTsQuery } from "./tsquery";
import { stripAccents } from "../../shared/terms";
import { runPgPrune } from "./prune";
import { leasePgPool, type PgConnectionInput, type PgPoolLease, type PgSql } from "../../db/pg-pool";
import {
  ensureFoldColumn,
  ensureFoldIndex,
  isMovingPages,
  ensureHitsColumns,
  ensureHitsIndex,
} from "./maintenance";
import { dropSchema } from "./word-lock";
import { ensureWordTables } from "./word-schema";
import { wordsNeedWork } from "./word-upkeep";
import { fewQueries, PageScans, type Holding } from "../../pages/scan";
import type { DictionaryShelf } from "../../pages/shelf";
import { holdPagesStill, pgShelf } from "./page-schema";
import { dropUnusedPages } from "./drop-pages";
import { ReadPool } from "../../reads/read-pool";
import type { WordJobTarget } from "../../words/job-worker";
import { importPgRows } from "./import-rows";
import {
  countHits,
  countType,
  exportCursor,
  lastPageId,
  listHits,
  liveSegments,
  matchingQueries,
  selectExact,
  selectFuzzy,
  selectSample,
  selectSubstring,
  sumSchemaSize,
  writePgRows,
} from "./statements";

export class PgAdapter implements IndexerAdapter {
  private readonly _lease: PgPoolLease;
  private readonly _sql: PgSql;
  private readonly _types = new Set<string>();
  private readonly _foldColumn = new Set<string>();
  private readonly _foldReady = new Set<string>();

  private readonly _reads = new ReadPool();
  private readonly _shelves = new Map<string, DictionaryShelf>();
  private readonly _scans = new PageScans();
  private readonly _sizeChecked = new Map<string, number>();
  private readonly _marks: CompressionMarks;

  constructor(private readonly _connection: PgConnectionInput) {
    const connection = _connection;
    this._lease = leasePgPool(connection);
    this._sql = this._lease.sql;
    this._marks = new CompressionMarks(this._sql);
  }

  async boot(): Promise<void> {
    try {
      const rows = await this._sql<{ table_schema: string }[]>`
        SELECT DISTINCT table_schema
        FROM information_schema.tables
        WHERE table_name = 'urls'
          AND table_schema NOT IN ('public', 'information_schema', 'pg_catalog')
      `;
      for (const row of rows) this._types.add(row.table_schema);
      logger.info(
        "indexer",
        `postgres adapter booted, found types: [${Array.from(this._types).join(", ")}]`,
      );
      for (const schema of this._types) {
        try {
          await ensureHitsIndex(this._sql, schema);
          await ensureHitsColumns(this._sql, schema);
        } catch (err) {
          logger.warn(
            "indexer",
            `hits maintenance failed for schema=${schema}`,
            err,
          );
        }
        await this._prepareFold(schema);
        await ensureWordTables(this._sql, schema);
      }
    } catch (err) {
      logger.error("indexer", "postgres adapter boot failed", err);
      throw err;
    }
  }

  async open(type: string): Promise<void> {
    const schema = safeSlug(type);
    if (this._types.has(schema)) return;

    await this._sql.begin(async (tx) => initPgSchema(tx, schema));
    await ensureHitsIndex(this._sql, schema);
    await ensureHitsColumns(this._sql, schema);
    await ensureWordTables(this._sql, schema);

    this._types.add(schema);
    await this._prepareFold(schema);
  }

  private async _prepareFold(schema: string): Promise<void> {
    try {
      if (!(await ensureFoldColumn(this._sql, schema))) return;
      this._foldColumn.add(schema);
    } catch (err) {
      logger.warn(
        "indexer",
        `accent-insensitive column unavailable for schema=${schema}, will retry on next boot`,
        err,
      );
      return;
    }
    if (await isMovingPages(this._sql, schema)) return;
    void ensureFoldIndex(this._sql, schema)
      .then((ready) => {
        if (ready && this._foldColumn.has(schema)) this._foldReady.add(schema);
      })
      .catch((err) =>
        logger.warn(
          "indexer",
          `accent-insensitive index build failed for schema=${schema}, will retry on next boot`,
          err,
        ),
      );
  }

  discoverTypes(): string[] {
    return Array.from(this._types);
  }

  async close(): Promise<void> {
    this._reads.stop();
    try {
      await this._lease.release();
    } catch (err) {
      logger.warn("indexer", "postgres close failed", err);
    }
  }

  async checkpoint(_type: string): Promise<void> {}

  async writeBatch(type: string, rows: IndexRow[], now: number, window: number, isPacking = false): Promise<void> {
    const schema = safeSlug(type);
    await this.open(type);
    const withFold = this._foldColumn.has(schema);
    await this._sql.begin(async (tx) => writePgRows(tx, schema, rows, now, window, withFold, isPacking));
  }

  async importRows(
    type: string,
    rows: ExportRow[],
    isPacking = false,
  ): Promise<{ urls: number; hits: number }> {
    const schema = safeSlug(type);
    await this.open(type);
    return importPgRows(this._sql, schema, type, rows, this._foldColumn.has(schema), isPacking);
  }

  async queryExact(
    type: string,
    queryNorm: string,
    limit: number,
    offset = 0,
  ): Promise<UrlRow[]> {
    const schema = safeSlug(type);
    try {
      return await selectExact(this._sql, this._shelf(schema), schema, type, queryNorm, limit, offset);
    } catch (err) {
      logger.warn("indexer", `queryExact failed for type=${type}`, err);
      return [];
    }
  }

  async queryFuzzy(
    type: string,
    queryNorm: string,
    limit: number,
    offset = 0,
  ): Promise<UrlRow[]> {
    const schema = safeSlug(type);
    const pgExpr = buildTsQuery(queryNorm);
    if (!pgExpr) return [];
    const foldExpr = this._foldReady.has(schema) ? buildTsQuery(stripAccents(queryNorm)) : null;
    try {
      return await selectFuzzy(this._sql, schema, type, queryNorm, pgExpr, limit, offset, foldExpr || null);
    } catch (err) {
      logger.warn("indexer", `queryFuzzy failed for type=${type}`, err);
      return [];
    }
  }

  private _shelf(schema: string): DictionaryShelf {
    let shelf = this._shelves.get(schema);
    if (!shelf) {
      shelf = pgShelf(this._sql, schema);
      this._shelves.set(schema, shelf);
    }
    return shelf;
  }

  private async _holding(schema: string, needle: string): Promise<Holding> {
    if (!needle) return { pages: [], queries: null };
    const sql = this._sql;
    const target = this._readTarget(schema);
    return this._scans.find(`${schema} ${needle}`, needle, {
      lanes: this._reads.lanes,
      lastId: () => lastPageId(sql, schema),
      segments: () => liveSegments(sql, schema),
      queries: async () => fewQueries(await matchingQueries(sql, schema, needle)),
      pick: (request) => this._reads.read<Uint8Array | null>({ target, request }),
      look: (request) => this._reads.read<number[]>({ target, request }),
    });
  }

  private _readTarget(schema: string) {
    return { kind: "postgres" as const, connection: this._connection, schema };
  }

  async queryWords(
    type: string,
    queryNorm: string,
    depth: number,
    minHeld: number,
  ): Promise<UrlRow[] | null> {
    const schema = safeSlug(type);
    if (!this._types.has(schema)) return [];
    try {
      return await this._reads.read({
        target: this._readTarget(schema),
        request: { op: "words", query: queryNorm, depth, minHeld },
      });
    } catch (err) {
      logger.warn("indexer", `queryWords failed for type=${type}`, err);
      return null;
    }
  }

  async wordJob(type: string): Promise<WordJobTarget | null> {
    const schema = safeSlug(type);
    return (await wordsNeedWork(this._sql, schema, this._sizeChecked))
      ? { kind: "postgres", connection: this._connection, schema }
      : null;
  }

  agreeOnCompression(isWanted: boolean): Promise<boolean> {
    return this._marks.agree(isWanted);
  }

  leaveCompression(): Promise<void> {
    return this._marks.unmark();
  }

  isPlainFile(): boolean {
    return false;
  }

  async pageJob(type: string, isPacking: boolean): Promise<WordJobTarget | null> {
    const schema = safeSlug(type);
    const sql = this._sql;
    const [due] = await sql<{ due: boolean }[]>`
      SELECT ${isPacking
        ? sql`ready AND EXISTS (SELECT 1 FROM ${sql(schema)}.urls)`
        : sql`EXISTS (SELECT 1 FROM ${sql(schema)}.pages)`} AS due
      FROM ${sql(schema)}.word_state WHERE id = 1
    `;
    const isDue = due?.due || (await isMovingPages(sql, schema));
    return isDue ? { kind: "postgres", connection: this._connection, schema } : null;
  }

  async querySubstring(
    type: string,
    queryNorm: string,
    needles: string[],
    limit: number,
    offset = 0,
  ): Promise<UrlRow[]> {
    if (needles.length === 0) return [];
    const schema = safeSlug(type);
    try {
      const end = limit + offset;
      const plain = await selectSubstring(this._sql, schema, type, queryNorm, needles, end, 0);
      if (plain.length >= end) return plain.slice(offset);
      const packed = await this._reads.read<UrlRow[]>({
        target: this._readTarget(schema),
        request: { op: "embedded", type, query: queryNorm, needles, limit: end - plain.length },
      });
      return [...plain, ...packed].slice(offset, end);
    } catch (err) {
      logger.warn("indexer", `querySubstring failed for type=${type}`, err);
      return [];
    }
  }

  async getTypeCounts(type: string): Promise<TypeCounts> {
    const schema = safeSlug(type);
    try {
      return await countType(this._sql, schema);
    } catch (err) {
      logger.warn("indexer", `getTypeCounts failed for type=${type}`, err);
      return { hits: 0, urls: 0, queries: 0, packed: 0 };
    }
  }

  async totalDbSize(types: string[]): Promise<number> {
    if (types.length === 0) return 0;
    try {
      const schemas = types.map(safeSlug);
      return await sumSchemaSize(this._sql, schemas);
    } catch (err) {
      logger.warn("indexer", "totalDbSize failed", err);
      return 0;
    }
  }

  async listHitsForType(
    type: string,
    q: string | undefined,
    limit: number,
    offset: number,
  ): Promise<IndexerHitRow[]> {
    const schema = safeSlug(type);
    try {
      const needle = q?.trim().toLowerCase() ?? "";
      const found = await this._holding(schema, needle);
      return await listHits(this._sql, this._shelf(schema), schema, needle, found, limit, offset);
    } catch (err) {
      logger.warn("indexer", `listHitsForType failed for type=${type}`, err);
      return [];
    }
  }

  async countHitsForType(type: string, q: string | undefined): Promise<number> {
    const schema = safeSlug(type);
    try {
      const needle = q?.trim().toLowerCase() ?? "";
      return await countHits(this._sql, schema, needle, await this._holding(schema, needle));
    } catch (err) {
      logger.warn("indexer", `countHitsForType failed for type=${type}`, err);
      return 0;
    }
  }

  async sampleRows(type: string, limit: number): Promise<ExportRow[]> {
    const schema = safeSlug(type);
    try {
      return await selectSample(this._sql, this._shelf(schema), schema, limit);
    } catch (err) {
      logger.warn("indexer", `sampleRows failed for type=${type}`, err);
      return [];
    }
  }

  holdExport(): string {
    return "";
  }

  touchHold(): void { }

  freeExport(): void { }

  async *exportBatches(type: string, size: number): AsyncIterable<ExportRow[]> {
    const schema = safeSlug(type);
    try {
      const cursor = exportCursor(this._sql, schema, size);
      const shelf = this._shelf(schema);
      for await (const rows of cursor) yield await shelf.open<ExportRow>([...rows]);
    } catch (err) {
      logger.error("indexer", `exportBatches failed for type=${type}`, err);
      throw err;
    }
  }

  async deleteHitsForType(type: string, ids: number[]): Promise<void> {
    if (ids.length === 0) return;

    const schema = safeSlug(type);

    await this._sql.begin(async (tx) => {
      await holdPagesStill(tx, schema);
      const deleted = await tx<{ url_id: number }[]>`
        DELETE FROM ${tx(schema)}.query_hits
        WHERE id = ANY(${ids})
        RETURNING url_id
      `;

      const urlIds = [...new Set(deleted.map((r) => r.url_id))];

      if (urlIds.length === 0) return;

      await dropUnusedPages(tx, schema, urlIds);
    });
  }

  async clearType(type: string): Promise<void> {
    const schema = safeSlug(type);
    await this._reads.forget(this._readTarget(schema));
    await dropSchema(this._sql, schema);
    this._shelves.delete(schema);
    this._scans.forget();
    this._types.delete(schema);
    this._foldColumn.delete(schema);
    this._foldReady.delete(schema);
  }

  async pruneType(type: string, cfg: IndexerConfig): Promise<void> {
    const schema = safeSlug(type);
    try {
      await runPgPrune(this._sql, schema, cfg);
    } catch (err) {
      logger.warn("indexer", `pruneType failed for type=${type}`, err);
    }
  }
}
