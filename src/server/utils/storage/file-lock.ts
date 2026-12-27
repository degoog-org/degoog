import { Database } from "bun:sqlite";
import { mkdir } from "fs/promises";
import { dirname } from "path";

const LOCK_SUFFIX = ".lock";
const RETRY_MS = 25;
const TIMEOUT_MS = 10_000;

const _isBusy = (err: unknown): boolean =>
  err instanceof Error && "code" in err && String(err.code).startsWith("SQLITE_BUSY");

const _acquire = async (db: Database, path: string): Promise<void> => {
  const deadline = Date.now() + TIMEOUT_MS;
  for (;;) {
    try {
      db.exec("BEGIN IMMEDIATE");
      return;
    } catch (err) {
      if (!_isBusy(err)) throw err;
      if (Date.now() >= deadline) {
        throw new Error(`timed out waiting for the lock on ${path}`, { cause: err });
      }
      await Bun.sleep(RETRY_MS);
    }
  }
};

export const withFileLock = async <T>(
  path: string,
  fn: () => Promise<T>,
): Promise<T> => {
  await mkdir(dirname(path), { recursive: true });
  const db = new Database(`${path}${LOCK_SUFFIX}`, { create: true });
  try {
    await _acquire(db, path);
    return await fn();
  } finally {
    db.close();
  }
};
