import { unlinkSync } from "fs";
import { getAdapter } from "../db/factory";
import { logger } from "../../utils/logger";
import { openExportSession, type NewExport } from "./sessions";

interface Preparing {
  type: string;
  isDropped: boolean;
  hasFailed: boolean;
}

const _preparing = new Map<string, Preparing>();

const _throwAway = ({ path, cleanup, hold }: NewExport): void => {
  if (cleanup) unlinkSync(path);
  else getAdapter().freeExport(hold);
};

export const isPreparing = (type: string): boolean =>
  [..._preparing.values()].some((one) => one.type === type && !one.hasFailed);

export const prepareExport = (
  type: string,
  build: () => Promise<NewExport>,
): { id: string; done: Promise<boolean> } => {
  const id = crypto.randomUUID().replaceAll("-", "");
  const entry: Preparing = { type, isDropped: false, hasFailed: false };
  _preparing.set(id, entry);
  const run = async (): Promise<boolean> => {
    try {
      const built = await build();
      _preparing.delete(id);
      if (entry.isDropped) _throwAway(built);
      else openExportSession(built, id);
      return true;
    } catch (err) {
      logger.error("indexer", `export failed for type=${type}`, err);
      entry.hasFailed = true;
      if (entry.isDropped) _preparing.delete(id);
      return false;
    }
  };
  return { id, done: run() };
};

export const preparingState = (id: string): "preparing" | "failed" | null => {
  const entry = _preparing.get(id);
  if (!entry) return null;
  return entry.hasFailed ? "failed" : "preparing";
};

export const dropPreparing = (id: string): void => {
  const entry = _preparing.get(id);
  if (!entry) return;
  entry.isDropped = true;
  if (entry.hasFailed) _preparing.delete(id);
};
