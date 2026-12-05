import type { Database } from "bun:sqlite";

const WAL_OFF_VALUES = new Set(["0", "false", "no", "off"]);

export const isSqliteWalEnabled = (): boolean =>
  !WAL_OFF_VALUES.has((process.env.DEGOOG_SQLITE_WAL ?? "").trim().toLowerCase());

export function applySqliteJournal(db: Database): void {
  if (isSqliteWalEnabled()) {
    db.exec("PRAGMA journal_mode = WAL");
    db.exec("PRAGMA synchronous = NORMAL");
    return;
  }
  db.exec("PRAGMA journal_mode = DELETE");
  db.exec("PRAGMA synchronous = FULL");
}
