import { getBase } from "../../utils/net/base-url";

const CHUNK_BYTES = 8 * 1024 * 1024;
const CHECK_EVERY_MS = 2_000;
const MOST_MISSED_CHECKS = 30;
const GONE_STATUSES = [404, 500];

interface StartResponse {
  sessionId?: string;
  size?: number;
  error?: string;
}

interface StatusResponse {
  isReady?: boolean;
  size?: number;
}

interface ChunkWriter {
  write: (bytes: Uint8Array) => Promise<void>;
  close: () => Promise<void>;
  abort: () => Promise<void>;
}

export interface DownloadOpts {
  headers?: Record<string, string>;
  onStatus?: (text: string) => void;
  onProgress?: (done: number, total: number) => void;
  onPreparing?: () => void;
}

const saveBlob = (parts: BlobPart[], filename: string): void => {
  const href = URL.createObjectURL(new Blob(parts, { type: "application/octet-stream" }));
  const a = document.createElement("a");
  a.href = href;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(href);
};

const _picker = (): ((opts: unknown) => Promise<unknown>) | undefined =>
  (window as unknown as { showSaveFilePicker?: (opts: unknown) => Promise<unknown> })
    .showSaveFilePicker;

export const canSaveStream = (): boolean => typeof _picker() === "function";

const openWriter = async (filename: string): Promise<ChunkWriter | null> => {
  const picker = _picker();

  if (picker) {
    try {
      const handle = (await picker({ suggestedName: filename })) as {
        createWritable: () => Promise<{
          write: (b: Uint8Array) => Promise<void>;
          close: () => Promise<void>;
          abort: () => Promise<void>;
        }>;
      };
      const stream = await handle.createWritable();
      return {
        write: (bytes) => stream.write(bytes),
        close: () => stream.close(),
        abort: () => stream.abort(),
      };
    } catch {
      return null;
    }
  }

  const parts: BlobPart[] = [];
  return {
    write: async (bytes) => {
      parts.push(bytes.slice().buffer);
    },
    close: async () => {
      saveBlob(parts, filename);
    },
    abort: async () => {},
  };
};

const _whenReady = async (sessionId: string, headers: Record<string, string>): Promise<number | null> => {
  const url = `${getBase()}/api/indexer/export/status?session=${encodeURIComponent(sessionId)}`;
  for (let missed = 0; missed < MOST_MISSED_CHECKS; ) {
    await new Promise((resolve) => setTimeout(resolve, CHECK_EVERY_MS));
    const res = await fetch(url, { headers }).catch(() => null);
    if (res && GONE_STATUSES.includes(res.status)) return null;
    const { isReady, size } = (res?.ok ? await res.json().catch(() => ({})) : {}) as StatusResponse;
    if (isReady && size !== undefined) return size;
    missed = isReady === false ? 0 : missed + 1;
  }
  return null;
};

export const downloadIndexerExport = async (
  type: string,
  opts?: DownloadOpts,
): Promise<void> => {
  const setStatus = (text: string): void => opts?.onStatus?.(text);
  const base = getBase();
  const headers = opts?.headers ?? {};

  setStatus("");
  const writer = await openWriter(`degoog-index-${type}.db`);
  if (!writer) return;
  let isSaved = false;
  try {
    const startRes = await fetch(`${base}/api/indexer/export/start`, {
      method: "POST",
      headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ type }),
    });
    const start = (await startRes.json().catch(() => ({}))) as StartResponse;
    if (!startRes.ok || !start.sessionId) {
      setStatus(start.error ?? `Export failed (${startRes.status})`);
      return;
    }

    const { sessionId } = start;
    try {
      if (start.size === undefined) opts?.onPreparing?.();
      const size = start.size ?? (await _whenReady(sessionId, headers));
      if (size === null) {
        setStatus("Export failed");
        return;
      }

      let done = 0;
      for (let pos = 0; pos < size; pos += CHUNK_BYTES) {
        const end = Math.min(size, pos + CHUNK_BYTES);
        const res = await fetch(
          `${base}/api/indexer/export/chunk?session=${encodeURIComponent(sessionId)}&start=${pos}&end=${end}`,
          { headers },
        );
        if (!res.ok) {
          setStatus(`Export failed (${res.status})`);
          return;
        }
        const bytes = new Uint8Array(await res.arrayBuffer());
        if (bytes.byteLength !== end - pos) {
          setStatus("Export failed (incomplete chunk)");
          return;
        }
        await writer.write(bytes);
        done += bytes.byteLength;
        opts?.onProgress?.(done, size);
      }
      await writer.close();
      isSaved = true;
    } finally {
      await fetch(`${base}/api/indexer/export/end`, {
        method: "POST",
        headers: { ...headers, "Content-Type": "application/json" },
        body: JSON.stringify({ session: sessionId }),
      }).catch(() => undefined);
    }
  } catch {
    setStatus("Download failed");
  } finally {
    if (!isSaved) await writer.abort().catch(() => undefined);
  }
};
