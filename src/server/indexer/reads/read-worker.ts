import { PgReader, type PgRequest } from "../adapters/postgres/reader";
import { SqliteReader, type ReadRequest } from "../adapters/sqlite/reader";
import type { PgConnectionInput } from "../db/pg-pool";
import type { IndexerHitRow } from "../../../shared/indexer";
import type { UrlRow } from "../types/adapter";

declare const self: Worker;

export type ReadTarget =
  | { kind: "sqlite"; file: string }
  | { kind: "postgres"; connection: PgConnectionInput; schema: string };

export type ReadJob =
  | { target: Extract<ReadTarget, { kind: "sqlite" }>; request: ReadRequest }
  | { target: Extract<ReadTarget, { kind: "postgres" }>; request: PgRequest };

export type ReadMessage =
  | { id: number; kind: "read"; job: ReadJob }
  | { id: number; kind: "close"; target: ReadTarget };

export type ReadResult = UrlRow[] | IndexerHitRow[] | number[] | string[] | Uint8Array | null;

export type ReadReply = { id: number; rows: ReadResult } | { id: number; error: string };

const _files = new Map<string, SqliteReader>();
const _schemas = new Map<string, PgReader>();

const _reader = <R>(readers: Map<string, R>, name: string, open: () => R): R => {
  const known = readers.get(name);
  if (known) return known;
  const reader = open();
  readers.set(name, reader);
  return reader;
};

const _read = ({ target, request }: ReadJob): Promise<ReadResult> => {
  if (target.kind === "sqlite") {
    return _reader(_files, target.file, () => new SqliteReader(target.file)).read(request as ReadRequest);
  }
  const { connection, schema } = target;
  return _reader(_schemas, schema, () => new PgReader(connection, schema)).read(request as PgRequest);
};

const _close = async (target: ReadTarget): Promise<void> => {
  if (target.kind === "sqlite") {
    _files.get(target.file)?.close();
    _files.delete(target.file);
    return;
  }
  const reader = _schemas.get(target.schema);
  _schemas.delete(target.schema);
  await reader?.close();
};

const _handle = async (message: ReadMessage): Promise<ReadReply> => {
  try {
    if (message.kind === "read") return { id: message.id, rows: await _read(message.job) };
    await _close(message.target);
    return { id: message.id, rows: null };
  } catch (err) {
    return { id: message.id, error: err instanceof Error ? err.message : String(err) };
  }
};

self.onmessage = (event: MessageEvent<ReadMessage>) => {
  void _handle(event.data).then((reply) => self.postMessage(reply));
};
