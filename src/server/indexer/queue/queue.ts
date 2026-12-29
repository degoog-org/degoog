import type { IndexRow } from "../recorders/default";
import { getAdapter, bootAdapter } from "../db/factory";
import { discoverTypes } from "../db/lifecycle";
import { safeSlug } from "../shared/safe-type";
import { getCompression } from "../config/compression";
import { getIndexerConfig } from "../config/load";
import { mutexFor } from "./locks";
import { stopWordUpkeep, wordPass } from "../words/upkeep";
import { logger } from "../../utils/logger";
import { clearTypeCache } from "../../extensions/engines/search-types";

const FLUSH_INTERVAL_MS = 3_000;
const PRUNE_INTERVAL_MS = 5 * 60_000;
const UPKEEP_CHECK_MS = 60_000;
const COMPRESSION_MARK_MS = 60_000;
const ROWS_PER_WRITE = 100;

const _pending = new Map<string, IndexRow[]>();

let _flushTimer: ReturnType<typeof setInterval> | null = null;
let _pruneTimer: ReturnType<typeof setInterval> | null = null;
let _markTimer: ReturnType<typeof setInterval> | null = null;
let _upkeepCheckedAt = 0;
let _starting: Promise<void> | null = null;

export const MAX_PENDING_PER_TYPE = 10_000;

const _capWarned = new Set<string>();

const _capBucket = (type: string, bucket: IndexRow[]): void => {
  const overflow = bucket.length - MAX_PENDING_PER_TYPE;
  if (overflow <= 0) return;
  bucket.splice(0, overflow);
  if (_capWarned.has(type)) return;
  _capWarned.add(type);
  logger.error(
    "indexer",
    `pending rows for type=${type} hit ${MAX_PENDING_PER_TYPE}, dropping the oldest until the queue flushes`,
  );
};

export const enqueue = (rows: IndexRow[]): void => {
  const touched = new Map<string, IndexRow[]>();
  for (const row of rows) {
    let bucket = _pending.get(row.engine_type);
    if (!bucket) {
      bucket = [];
      _pending.set(row.engine_type, bucket);
    }
    bucket.push(row);
    touched.set(row.engine_type, bucket);
  }
  for (const [type, bucket] of touched) _capBucket(type, bucket);
};

const _requeue = (type: string, rows: IndexRow[]): number => {
  const bucket = _pending.get(type) ?? [];
  const merged = [...rows, ...bucket];
  const overflow = merged.length - MAX_PENDING_PER_TYPE;
  if (overflow > 0) {
    logger.error(
      "indexer",
      `dropping ${overflow} unwritten rows for type=${type}, the retry buffer is full at ${MAX_PENDING_PER_TYPE}`,
    );
  }
  const kept = merged.slice(Math.max(0, overflow));
  _pending.set(type, kept);
  return kept.length;
};

export const startUpkeep = (): void => {
  if (!_flushTimer) return;
  _upkeepCheckedAt = Date.now();
  void wordPass();
};

const flushType = (type: string, rows: IndexRow[]): Promise<void> =>
  mutexFor(type)(async () => {
    let written = 0;
    try {
      const { rankingWindow } = await getIndexerConfig();
      const { isCompressed } = await getCompression();
      const isNewType = !discoverTypes().includes(safeSlug(type));
      const now = Date.now();
      while (written < rows.length) {
        const group = rows.slice(written, written + ROWS_PER_WRITE);
        await getAdapter().writeBatch(type, group, now, rankingWindow, isCompressed);
        written += group.length;
        await Bun.sleep(0);
      }
      if (isNewType) clearTypeCache();
    } catch (err) {
      const kept = _requeue(type, rows.slice(written));
      logger.warn(
        "indexer",
        `flush failed for type=${type}, ${kept} rows held for the next flush`,
        err,
      );
    }
  });

const _flushPending = async (): Promise<void> => {
  if (_pending.size === 0) return;
  const snapshot = new Map(_pending);
  _pending.clear();
  _capWarned.clear();
  await Promise.all(
    Array.from(snapshot.entries()).map(([type, rows]) =>
      rows.length > 0 ? flushType(type, rows) : Promise.resolve(),
    ),
  );
};

export const flushQueue = async (): Promise<void> => {
  await _flushPending();
  if (Date.now() - _upkeepCheckedAt >= UPKEEP_CHECK_MS) startUpkeep();
};

export const prunePass = async (): Promise<void> => {
  const types = discoverTypes();
  if (types.length === 0) return;
  const cfg = await getIndexerConfig();
  const adapter = getAdapter();
  await Promise.all(
    types.map((type) =>
      mutexFor(type)(async () => {
        try {
          await adapter.pruneType(type, cfg);
        } catch (err) {
          logger.warn("indexer", `scheduled prune failed for type=${type}`, err);
        }
      }),
    ),
  );
};

const _boot = async (): Promise<void> => {
  try {
    await bootAdapter();
    _flushTimer = setInterval(() => void flushQueue(), FLUSH_INTERVAL_MS);
    _pruneTimer = setInterval(() => void prunePass(), PRUNE_INTERVAL_MS);
    _markTimer = setInterval(() => void getCompression(), COMPRESSION_MARK_MS);
    await getCompression();
    startUpkeep();
  } finally {
    _starting = null;
  }
};

export const startQueue = (): Promise<void> => {
  if (_flushTimer) return Promise.resolve();
  if (!_starting) _starting = _boot();
  return _starting;
};

export const stopQueue = async (): Promise<void> => {
  if (_starting) await _starting.catch(() => {});
  if (_flushTimer) {
    clearInterval(_flushTimer);
    _flushTimer = null;
  }
  if (_pruneTimer) {
    clearInterval(_pruneTimer);
    _pruneTimer = null;
  }
  await stopWordUpkeep();
  await flushQueue();
  if (!_markTimer) return;
  clearInterval(_markTimer);
  _markTimer = null;
  await getAdapter()
    .leaveCompression()
    .catch((err) => logger.warn("indexer", "could not tell the other degoogs that this one stopped", err));
};
