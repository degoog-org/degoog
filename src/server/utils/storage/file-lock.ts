import { Database } from "bun:sqlite";
import { mkdir } from "fs/promises";
import { dirname } from "path";
import { logger } from "../logger";

const LOCK_SUFFIX = ".lock";
const RETRY_MS = 25;
const TIMEOUT_MS = 3_000;

export const isBusy = (err: unknown): boolean =>
  err instanceof Error && "code" in err && String(err.code).startsWith("SQLITE_BUSY");

const _acquire = async (db: Database): Promise<void> => {
  const deadline = Date.now() + TIMEOUT_MS;
  for (;;) {
    try {
      db.exec("BEGIN IMMEDIATE");
      return;
    } catch (err) {
      if (!isBusy(err) || Date.now() >= deadline) throw err;
      await Bun.sleep(RETRY_MS);
    }
  }
};

const _lock = async (lockPath: string): Promise<Database | null> => {
  let db: Database | null = null;
  try {
    await mkdir(dirname(lockPath), { recursive: true });
    db = new Database(lockPath, { create: true });
    await _acquire(db);
    return db;
  } catch (err) {
    db?.close();
    logger.warn(
      "file-lock",
      `could not lock ${lockPath}, carrying on without it. If this keeps happening, stop degoog and delete that file.`,
      err,
    );
    return null;
  }
};

export const withFileLock = async <T>(
  path: string,
  fn: () => Promise<T>,
): Promise<T> => {
  const db = await _lock(`${path}${LOCK_SUFFIX}`);
  try {
    return await fn();
  } finally {
    db?.close();
  }
};
