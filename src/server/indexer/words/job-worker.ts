import { PgWarehouse } from "../adapters/postgres/word-warehouse";
import { PgPageMover } from "../adapters/postgres/page-mover";
import { SqlitePageMover } from "../adapters/sqlite/page-mover";
import { runPageJob, type HoldWrites, type PageReport } from "../pages/job";
import { SqliteWarehouse } from "../adapters/sqlite/word-warehouse";
import type { PgConnectionInput } from "../db/pg-pool";
import { runWordJob, type JobReport } from "./job";
import type { WordWarehouse } from "./types";

declare const self: Worker;

export type WordJobTarget =
  | { kind: "sqlite"; file: string }
  | { kind: "postgres"; connection: PgConnectionInput; schema: string };

export type UpkeepTask = "words" | "compress" | "uncompress";

export type UpkeepReport = JobReport | PageReport;

export interface WordJobMessage {
  target: WordJobTarget;
  dir: string;
  restShare: number;
  task: UpkeepTask;
}

export type WordJobReply = { report: UpkeepReport | null } | { error: string } | { holdWrites: boolean };

const _openWarehouse = (target: WordJobTarget): WordWarehouse =>
  target.kind === "sqlite"
    ? new SqliteWarehouse(target.file)
    : new PgWarehouse(target.connection, target.schema);

let _held: (() => void) | null = null;
let _isUnwanted = false;

const _holdWrites: HoldWrites = async (run) => {
  await new Promise<void>((resolve) => {
    _held = resolve;
    self.postMessage({ holdWrites: true } satisfies WordJobReply);
  });
  try {
    await run();
  } finally {
    self.postMessage({ holdWrites: false } satisfies WordJobReply);
  }
};

const _movePages = async ({ target, restShare, task }: WordJobMessage): Promise<PageReport | null> => {
  const mover =
    target.kind === "sqlite"
      ? new SqlitePageMover(target.file)
      : new PgPageMover(target.connection, target.schema);
  try {
    return await runPageJob(mover, task === "compress", restShare, _holdWrites, () => _isUnwanted);
  } finally {
    await mover.close().catch(() => {});
  }
};

const _run = async (message: WordJobMessage): Promise<WordJobReply> => {
  const { target, dir, restShare, task } = message;
  let warehouse: WordWarehouse | null = null;
  try {
    if (task !== "words") return { report: await _movePages(message) };
    warehouse = _openWarehouse(target);
    return { report: await runWordJob(warehouse, dir, restShare) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  } finally {
    await warehouse?.close().catch(() => {});
  }
};

self.onmessage = (event: MessageEvent<WordJobMessage | "held" | "unwanted">) => {
  if (event.data === "unwanted") {
    _isUnwanted = true;
    return;
  }
  if (event.data === "held") {
    _held?.();
    return;
  }
  void _run(event.data).then((reply) => self.postMessage(reply));
};
