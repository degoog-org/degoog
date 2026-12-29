import { SqliteReader, type ReadRequest } from "./reader";

declare const self: Worker;

export type ReadMessage =
  | { id: number; kind: "read"; file: string; request: ReadRequest }
  | { id: number; kind: "close"; file: string };

export type ReadReply = { id: number; rows: Awaited<ReturnType<SqliteReader["read"]>> } | { id: number; error: string };

const _readers = new Map<string, SqliteReader>();

const _readerFor = (file: string): SqliteReader => {
  let reader = _readers.get(file);
  if (!reader) {
    reader = new SqliteReader(file);
    _readers.set(file, reader);
  }
  return reader;
};

const _handle = async (message: ReadMessage): Promise<ReadReply> => {
  try {
    if (message.kind === "read") {
      return { id: message.id, rows: await _readerFor(message.file).read(message.request) };
    }
    _readers.get(message.file)?.close();
    _readers.delete(message.file);
    return { id: message.id, rows: null };
  } catch (err) {
    return { id: message.id, error: err instanceof Error ? err.message : String(err) };
  }
};

self.onmessage = (event: MessageEvent<ReadMessage>) => {
  void _handle(event.data).then((reply) => self.postMessage(reply));
};
