import { readdirSync, unlinkSync } from "fs";
import { basename, dirname, join } from "path";

const _prefixOf = (indexFile: string): string =>
  basename(indexFile).replace(/^index-/, "words-").replace(/\.db$/, "-");

export const segmentFile = (indexFile: string, id: number): string =>
  join(dirname(indexFile), `${_prefixOf(indexFile)}${id}.db`);

export const lockFile = (indexFile: string): string =>
  join(dirname(indexFile), `${_prefixOf(indexFile)}building.lock`);

export const segmentIdsOnDisk = (indexFile: string): number[] => {
  const prefix = _prefixOf(indexFile);
  return readdirSync(dirname(indexFile))
    .filter((f) => f.startsWith(prefix) && f.endsWith(".db"))
    .map((f) => f.slice(prefix.length, -3))
    .filter((id) => /^\d+$/.test(id))
    .map(Number);
};

export const removeSegmentFile = (indexFile: string, id: number): void => {
  const file = segmentFile(indexFile, id);
  for (const path of [file, `${file}-journal`]) {
    try {
      unlinkSync(path);
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
    }
  }
};
