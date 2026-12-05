import type { Database } from "bun:sqlite";

const _WAL_OFF = new Set(["0", "false", "no", "off"]);

export const isSqliteWalEnabled = (): boolean =>
  !_WAL_OFF.has((process.env.DEGOOG_SQLITE_WAL ?? "").trim().toLowerCase());

export const applySqliteJournal = (db: Database): void => {
  if (isSqliteWalEnabled()) {
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA synchronous = NORMAL");
    return;
  }
  db.exec("PRAGMA journal_mode = DELETE");
  db.exec("PRAGMA synchronous = FULL");
};
