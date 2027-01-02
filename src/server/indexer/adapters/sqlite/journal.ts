import type { Database } from "bun:sqlite";
import { isBusy } from "../../../utils/storage/file-lock";

export const BUSY_TIMEOUT_MS = 5_000;
const MODE_TRIES = 5;

const WAL_OFF_VALUES = new Set(["0", "false", "no", "off"]);

export const isSqliteWalEnabled = (): boolean =>
  !WAL_OFF_VALUES.has((process.env.DEGOOG_SQLITE_WAL ?? "").trim().toLowerCase());

const _waitForTurn = (db: Database): void => {
  db.exec("BEGIN IMMEDIATE; COMMIT");
};

const _setMode = (db: Database, mode: string, tries = MODE_TRIES): void => {
  try {
    db.exec(`PRAGMA journal_mode = ${mode}`);
  } catch (err) {
    if (!isBusy(err) || tries <= 1) throw err;
    _waitForTurn(db);
    _setMode(db, mode, tries - 1);
  }
};

export function applySqliteJournal(db: Database): void {
  db.exec(`PRAGMA busy_timeout = ${BUSY_TIMEOUT_MS}`);
  if (isSqliteWalEnabled()) {
    _setMode(db, "WAL");
    db.exec("PRAGMA synchronous = NORMAL");
    return;
  }
  _setMode(db, "DELETE");
  db.exec("PRAGMA synchronous = FULL");
}
