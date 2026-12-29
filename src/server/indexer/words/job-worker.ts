import { PgWarehouse } from "../adapters/postgres/word-warehouse";
import { SqliteWarehouse } from "../adapters/sqlite/word-warehouse";
import type { PgConnectionInput } from "../db/pg-pool";
import { runWordJob, type JobReport } from "./job";
import type { WordWarehouse } from "./types";

declare const self: Worker;

export type WordJobTarget =
  | { kind: "sqlite"; file: string }
  | { kind: "postgres"; connection: PgConnectionInput; schema: string };

export interface WordJobMessage {
  target: WordJobTarget;
  dir: string;
  restShare: number;
}

export type WordJobReply = { report: JobReport | null } | { error: string };

const _openWarehouse = (target: WordJobTarget): WordWarehouse =>
  target.kind === "sqlite"
    ? new SqliteWarehouse(target.file)
    : new PgWarehouse(target.connection, target.schema);

const _run = async ({ target, dir, restShare }: WordJobMessage): Promise<WordJobReply> => {
  let warehouse: WordWarehouse | null = null;
  try {
    warehouse = _openWarehouse(target);
    return { report: await runWordJob(warehouse, dir, restShare) };
  } catch (err) {
    return { error: err instanceof Error ? err.message : String(err) };
  } finally {
    await warehouse?.close().catch(() => {});
  }
};

self.onmessage = (event: MessageEvent<WordJobMessage>) => {
  void _run(event.data).then((reply) => self.postMessage(reply));
};
