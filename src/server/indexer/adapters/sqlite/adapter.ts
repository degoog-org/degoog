import { Database, type Statement } from "bun:sqlite";
import type { IndexerHitRow } from "../../../../shared/indexer";
import { mkdirSync, readdirSync, statSync, unlinkSync } from "fs";
import type { IndexRow } from "../../recorders/default";
import type { IndexerConfig } from "../../types/config";
import type { IndexerAdapter, UrlRow, TypeCounts, ExportRow } from "../../types/adapter";
import { safeSlug } from "../../shared/safe-type";
import { indexerDir, indexerDbForType } from "../../../utils/paths";
import { logger } from "../../../utils/logger";
import type { PageText } from "../../words/page-words";
import { FTS_TRIGGERS_DDL, SQLITE_SCHEMA_DDL } from "./schema";
import {
  UPSERT_URL,
  UPSERT_HIT,
  EXACT_SQL,
  EXPORT_PAGES_SQL,
} from "./statements";
import { fewQueries, PageScans, type CheckRequest, type Holding, type PickRequest, type ScanRequest } from "../../pages/scan";
import type { DictionaryShelf, MaybePacked } from "../../pages/shelf";
import { canPack, holdsPages, isHalfMoved, PageShelf, sqliteShelf } from "./page-store";
import { createRowImporter, urlParams } from "./import-rows";

import { dropHits, runSqlitePrune } from "./prune";
import { migrateHits } from "./migrate-hits";
import { ExportHolds, setAutoCheck } from "./export-holds";
import { applySqliteJournal, isSqliteWalEnabled } from "./journal";
import type { ReadResult } from "../../reads/read-worker";
import { ReadPool } from "../../reads/read-pool";
import type { ReadRequest } from "./reader";
import { removeSegmentFile, segmentFile, segmentIdsOnDisk } from "./word-files";
import { FreshWords, markForBuild, prepareWords, wordsNeedWork } from "./word-upkeep";
import type { WordJobTarget } from "../../words/job-worker";

type SearchRequest = Exclude<ReadRequest, ScanRequest | CheckRequest | PickRequest>;

const BUSY_TIMEOUT_MS = 5_000;

export class SqliteAdapter implements IndexerAdapter {
  private readonly _dbs = new Map<string, Database>();
  private readonly _upsertUrlStmts = new Map<string, Statement>();
  private readonly _upsertHitStmts = new Map<string, Statement>();
  private readonly _exactQs = new Map<string, Statement>();
  private readonly _sampleQs = new Map<string, Statement>();
  private readonly _reads = new ReadPool();
  private readonly _clearing = new Set<string>();
  private readonly _shelves = new Map<string, DictionaryShelf>();
  private readonly _scans = new PageScans();
  private readonly _sizeChecked = new Map<string, number>();
  private readonly _holds = new ExportHolds(this._dbs);

  async boot(): Promise<void> { }

  async open(type: string): Promise<void> {
    const key = safeSlug(type);
    if (this._dbs.has(key)) return;
    this._openDb(key);
  }

  private _openDb(key: string): Database {
    const existing = this._dbs.get(key);
    if (existing) return existing;
    mkdirSync(indexerDir(), { recursive: true });
    const db = new Database(indexerDbForType(key), { create: true });
    applySqliteJournal(db);
    db.exec("PRAGMA foreign_keys = OFF");
    db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
    if (this._holds.isHeld(key)) setAutoCheck(db, 0);
    try {
      db.transaction(() => {
        for (const sql of SQLITE_SCHEMA_DDL) db.exec(sql);
        if (!isHalfMoved(db)) for (const sql of FTS_TRIGGERS_DDL) db.exec(sql);
        migrateHits(db);
        prepareWords(db, indexerDbForType(key));
      })();
    } catch (err) {
      logger.error("indexer", `schema init failed for type=${key}`, err);
      throw err;
    }
    this._dbs.set(key, db);
    return db;
  }

  private _db(type: string): Database {
    return this._openDb(safeSlug(type));
  }

  private _stmt(cache: Map<string, Statement>, type: string, sql: string): Statement {
    const key = safeSlug(type);
    let stmt = cache.get(key);
    if (!stmt) {
      stmt = this._db(type).prepare(sql);
      cache.set(key, stmt);
    }
    return stmt;
  }

  discoverTypes(): string[] {
    try {
      return readdirSync(indexerDir())
        .filter((f) => f.startsWith("index-") && f.endsWith(".db"))
        .map((f) => f.slice(6, -3));
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") {
        logger.debug("indexer", "indexer dir discovery failed", err);
      }
      return [];
    }
  }

  async close(): Promise<void> {
    this._reads.stop();
    for (const [type, db] of this._dbs) {
      try {
        db.exec("PRAGMA wal_checkpoint(TRUNCATE)");
        db.close();
      } catch (err) {
        logger.warn("indexer", `close failed for type=${type}`, err);
      }
    }
    this._dbs.clear();
    this._shelves.clear();
    for (const cache of [
      this._upsertUrlStmts, this._upsertHitStmts, this._exactQs,
     
      this._sampleQs,
    ]) cache.clear();
  }

  holdExport(type: string): string {
    return this._holds.hold(type);
  }

  touchHold(id: string): void {
    this._holds.touch(id);
  }

  freeExport(id: string): void {
    this._holds.release(id);
  }

  async checkpoint(type: string): Promise<void> {
    this._holds.checkpoint(type);
  }

  async writeBatch(type: string, rows: IndexRow[], now: number, window: number, isPacking = false): Promise<void> {
    this._holds.dropStale();
    const db = this._db(type);
    const upsertUrl = this._stmt(this._upsertUrlStmts, type, UPSERT_URL);
    const upsertHit = this._stmt(this._upsertHitStmts, type, UPSERT_HIT);
    const tx = db.transaction((batch: IndexRow[]) => {
      const words = new FreshWords(db);
      const packed = new PageShelf(db);
      const packs = isPacking && canPack(db);
      if (packs) packed.learn(batch);
      for (const row of batch) {
        const settled = packs ? packed.settle(row, now) : null;
        const still = settled ? settled.page : packed.unchanged(row, now);
        const before = settled ? settled.before : (still ?? words.known(row.url_norm));
        const urlIdRow = still ?? (upsertUrl!.get(urlParams(row, now, now)) as PageText);
        words.save(urlIdRow, before);
        upsertHit!.run({
          $query_norm: row.query_norm,
          $engine_type: row.engine_type,
          $url_id: urlIdRow.id,
          $best_position: row.position,
          $sources_json: row.sources_json,
          $filters_json: row.filters_json,
          $meta_json: row.meta_json,
          $first_seen: now,
          $last_seen: now,
          $window: window,
        });
      }
    });
    tx.immediate(rows);
  }

  async importRows(type: string, rows: ExportRow[], isPacking = false): Promise<{ urls: number; hits: number }> {
    const db = this._db(type);
    const bringIn = createRowImporter(db, true, isPacking && canPack(db) && holdsPages(db));
    return db
      .transaction(() => {
        const added = bringIn(rows, type);
        if (added.urls > 0) markForBuild(db);
        return added;
      })
      .immediate();
  }

  async queryExact(type: string, queryNorm: string, limit: number, offset = 0): Promise<UrlRow[]> {
    try {
      const stmt = this._stmt(this._exactQs, type, EXACT_SQL);
      return this._shelf(type).openNow(stmt.all(queryNorm, type, limit, offset) as (UrlRow & MaybePacked)[]);
    } catch (err) {
      logger.warn("indexer", `queryExact failed for type=${type}`, err);
      return [];
    }
  }

  private _shelf(type: string): DictionaryShelf {
    const key = safeSlug(type);
    let shelf = this._shelves.get(key);
    if (!shelf) {
      shelf = sqliteShelf(this._db(key));
      this._shelves.set(key, shelf);
    }
    return shelf;
  }

  private async _ask<Result extends ReadResult>(type: string, request: ReadRequest): Promise<Result> {
    const key = safeSlug(type);
    if (this._clearing.has(key)) throw new Error("the index is being cleared");
    this._db(key);
    return this._reads.read<Result>({ target: { kind: "sqlite", file: indexerDbForType(key) }, request });
  }

  private _lastPageId(type: string): number {
    const { last } = this._db(type)
      .query("SELECT MAX(COALESCE((SELECT MAX(id) FROM pages), 0), COALESCE((SELECT MAX(id) FROM urls), 0)) AS last")
      .get() as { last: number };
    return last;
  }

  private _liveSegments(type: string): number[] | null {
    const db = this._db(type);
    const state = db.query("SELECT ready FROM word_state WHERE id = 1").get() as { ready: number } | null;
    if (!state?.ready) return null;
    const rows = db.query("SELECT id FROM word_segments WHERE retired_at IS NULL ORDER BY id").values() as [number][];
    return rows.map(([id]) => id);
  }

  private async _holding(type: string, needle: string): Promise<Holding> {
    if (!needle) return { pages: [], queries: null };
    return this._scans.find(`${safeSlug(type)} ${needle}`, needle, {
      lanes: this._reads.lanes,
      lastId: async () => this._lastPageId(type),
      segments: async () => this._liveSegments(type),
      queries: async () => fewQueries(await this._ask<string[]>(type, { op: "queries", needle })),
      pick: (request) => this._ask<Uint8Array | null>(type, request),
      look: (request) => this._ask<number[]>(type, request),
    });
  }

  private async _read(type: string, request: SearchRequest): Promise<UrlRow[] | null> {
    if (this._clearing.has(safeSlug(type))) return [];
    try {
      this._db(type);
      const target = { kind: "sqlite" as const, file: indexerDbForType(safeSlug(type)) };
      return await this._reads.read({ target, request });
    } catch (err) {
      logger.warn("indexer", `${request.op} search failed for type=${type}`, err);
      return request.op === "words" ? null : [];
    }
  }

  async queryWords(
    type: string,
    queryNorm: string,
    depth: number,
    minHeld: number,
  ): Promise<UrlRow[] | null> {
    return this._read(type, { op: "words", query: queryNorm, depth, minHeld });
  }

  async queryFuzzy(type: string, queryNorm: string, limit: number, offset = 0): Promise<UrlRow[]> {
    return (await this._read(type, { op: "fuzzy", type, query: queryNorm, limit, offset })) ?? [];
  }

  async querySubstring(
    type: string,
    queryNorm: string,
    needles: string[],
    limit: number,
    offset = 0,
  ): Promise<UrlRow[]> {
    if (needles.length === 0) return [];
    return (
      (await this._read(type, { op: "substring", type, query: queryNorm, needles, limit, offset })) ?? []
    );
  }

  async wordJob(type: string): Promise<WordJobTarget | null> {
    const key = safeSlug(type);
    return wordsNeedWork(this._db(key), key, this._sizeChecked)
      ? { kind: "sqlite", file: indexerDbForType(key) }
      : null;
  }

  async pageJob(type: string, isPacking: boolean): Promise<WordJobTarget | null> {
    const key = safeSlug(type);
    const db = this._db(key);
    const { due } = db
      .query(
        isPacking
          ? `SELECT ready AND EXISTS (SELECT 1 FROM urls) AS due
             FROM word_state WHERE id = 1`
          : "SELECT EXISTS (SELECT 1 FROM pages) AS due",
      )
      .get() as { due: number };
    const isUnfinished = db.query("SELECT 1 FROM page_move WHERE is_big > 0").get() !== null;
    if (!due && !isUnfinished) return null;
    if (this._holds.isHeld(key)) return null;
    db.exec("INSERT OR IGNORE INTO page_move (id, is_big) VALUES (1, 0)");
    return { kind: "sqlite", file: indexerDbForType(key) };
  }

  async agreeOnCompression(isWanted: boolean): Promise<boolean> {
    return isWanted;
  }

  async leaveCompression(): Promise<void> {}

  isPlainFile(type: string): boolean {
    const { plain } = this._db(type)
      .query("SELECT NOT EXISTS (SELECT 1 FROM pages) AND NOT EXISTS (SELECT 1 FROM page_move) AS plain")
      .get() as { plain: number };
    return plain === 1;
  }

  async getTypeCounts(type: string): Promise<TypeCounts> {
    try {
      const [hits, urls, queries, packed] = await this._ask<number[]>(type, { op: "typeCounts" });
      return { hits, urls, queries, packed };
    } catch (err) {
      logger.warn("indexer", `getTypeCounts failed for type=${type}`, err);
      return { hits: 0, urls: 0, queries: 0, packed: 0 };
    }
  }

  async totalDbSize(types: string[]): Promise<number> {
    let total = 0;
    for (const type of types) {
      try {
        const file = indexerDbForType(safeSlug(type));
        total += statSync(file).size;
        for (const id of segmentIdsOnDisk(file)) total += statSync(segmentFile(file, id)).size;
      } catch {
        // file may not be flushed to disk yet. Not leaving a log or it'll spam.
      }
    }
    return total;
  }

  async listHitsForType(
    type: string,
    q: string | undefined,
    limit: number,
    offset: number,
  ): Promise<IndexerHitRow[]> {
    try {
      const needle = q?.trim().toLowerCase() ?? "";
      const found = await this._holding(type, needle);
      return await this._ask<IndexerHitRow[]>(type, { op: "hits", needle, found, limit, offset });
    } catch (err) {
      logger.warn("indexer", `listHitsForType failed for type=${type}`, err);
      return [];
    }
  }

  async countHitsForType(type: string, q: string | undefined): Promise<number> {
    try {
      const needle = q?.trim().toLowerCase() ?? "";
      const found = await this._holding(type, needle);
      const [count] = await this._ask<number[]>(type, { op: "hitCount", needle, found });
      return count;
    } catch (err) {
      logger.warn("indexer", `countHitsForType failed for type=${type}`, err);
      return 0;
    }
  }

  async sampleRows(type: string, limit: number): Promise<ExportRow[]> {
    try {
      const stmt = this._stmt(this._sampleQs, type, `${EXPORT_PAGES_SQL} ORDER BY h.last_seen DESC LIMIT ?`);
      return this._shelf(type).openNow(stmt.all(limit) as (ExportRow & MaybePacked)[]);
    } catch (err) {
      logger.warn("indexer", `sampleRows failed for type=${type}`, err);
      return [];
    }
  }

  async *exportBatches(type: string, size: number): AsyncIterable<ExportRow[]> {
    let stmt: Statement;
    let own: Database | null = null;
    const shared = this._db(type);
    try {
      if (isSqliteWalEnabled()) own = new Database(indexerDbForType(safeSlug(type)), { create: false, readwrite: true });
      own?.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}; PRAGMA query_only = 1`);
      stmt = (own ?? shared).prepare(EXPORT_PAGES_SQL);
    } catch (err) {
      own?.close();
      logger.error("indexer", `exportBatches failed for type=${type}`, err);
      throw err;
    }
    const shelf = sqliteShelf(own ?? shared);
    let batch: (ExportRow & MaybePacked)[] = [];
    try {
      for (const row of stmt.iterate() as Iterable<ExportRow & MaybePacked>) {
        batch.push(row);
        if (batch.length < size) continue;
        yield shelf.openNow<ExportRow>(batch);
        batch = [];
      }
      if (batch.length > 0) yield shelf.openNow<ExportRow>(batch);
    } finally {
      stmt.finalize();
      own?.close();
    }
  }

  async deleteHitsForType(type: string, ids: number[]): Promise<void> {
    if (ids.length === 0) return;
    const db = this._db(type);
    db.transaction(() => dropHits(db, "id IN (SELECT value FROM json_each(?))", JSON.stringify(ids)))();
    this._scans.forget();
  }

  async clearType(type: string): Promise<void> {
    const key = safeSlug(type);
    this._clearing.add(key);
    try {
      await this._reads.forget({ kind: "sqlite", file: indexerDbForType(key) });
      this._removeType(key);
    } finally {
      this._clearing.delete(key);
    }
  }

  private _removeType(key: string): void {
    this._holds.dropType(key);
    const db = this._db(key);
    db.exec("DELETE FROM word_fresh");
    db.exec("DELETE FROM query_hits");
    db.exec("DELETE FROM urls");
    db.exec("DELETE FROM pages");
    db.exec("INSERT INTO urls_fts(urls_fts) VALUES('rebuild')");
    db.exec("VACUUM");
    db.close();
    this._dbs.delete(key);
    this._shelves.delete(key);
    this._scans.forget();
    this._upsertUrlStmts.delete(key);
    this._upsertHitStmts.delete(key);
    this._exactQs.delete(key);
    this._sampleQs.delete(key);
    const dbFile = indexerDbForType(key);
    for (const id of segmentIdsOnDisk(dbFile)) removeSegmentFile(dbFile, id);
    for (const file of [dbFile, `${dbFile}-wal`, `${dbFile}-shm`]) {
      try {
        unlinkSync(file);
      } catch (err) {
        logger.debug("indexer", `clearType: could not delete ${file} for type=${key}`, err);
      }
    }
  }

  async pruneType(type: string, cfg: IndexerConfig): Promise<void> {
    runSqlitePrune(this._db(type), cfg);
  }
}
