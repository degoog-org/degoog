import { availableParallelism } from "os";
import type { UrlRow } from "../../types/adapter";
import { logger } from "../../../utils/logger";
import type { ReadRequest } from "./reader";
import type { ReadMessage, ReadReply } from "./read-worker";

const MOST_WORKERS = 4;

interface Waiting {
  resolve: (rows: UrlRow[] | null) => void;
  reject: (err: Error) => void;
}

interface Hand {
  worker: Worker;
  waiting: Map<number, Waiting>;
}

type Unsent = ReadMessage extends infer M ? (M extends { id: number } ? Omit<M, "id"> : never) : never;

export class ReadPool {
  private readonly _hands: Hand[] = [];
  private readonly _size = Math.max(1, Math.min(MOST_WORKERS, availableParallelism() - 1));
  private _nextId = 1;

  private _hire(): Hand {
    const worker = new Worker(new URL("./read-worker.ts", import.meta.url).href);
    (worker as Worker & { unref(): void }).unref();
    const hand: Hand = { worker, waiting: new Map() };
    worker.onmessage = (event: MessageEvent<ReadReply>) => {
      const reply = event.data;
      const waiting = hand.waiting.get(reply.id);
      if (!waiting) return;
      hand.waiting.delete(reply.id);
      if ("error" in reply) waiting.reject(new Error(reply.error));
      else waiting.resolve(reply.rows);
    };
    worker.onerror = (event) => {
      logger.warn("indexer", "search worker crashed, starting a new one on the next search", event);
      this._dismiss(hand, "search worker crashed");
    };
    this._hands.push(hand);
    return hand;
  }

  private _dismiss(hand: Hand, reason: string): void {
    const at = this._hands.indexOf(hand);
    if (at >= 0) this._hands.splice(at, 1);
    hand.worker.terminate();
    for (const waiting of hand.waiting.values()) waiting.reject(new Error(reason));
    hand.waiting.clear();
  }

  private _send(hand: Hand, message: Unsent): Promise<UrlRow[] | null> {
    const id = this._nextId++;
    return new Promise((resolve, reject) => {
      hand.waiting.set(id, { resolve, reject });
      hand.worker.postMessage({ ...message, id });
    });
  }

  read(file: string, request: ReadRequest): Promise<UrlRow[] | null> {
    const idle = this._hands.find((h) => h.waiting.size === 0);
    const hand =
      idle ??
      (this._hands.length < this._size
        ? this._hire()
        : this._hands.reduce((a, b) => (b.waiting.size < a.waiting.size ? b : a)));
    return this._send(hand, { kind: "read", file, request });
  }

  async forget(file: string): Promise<void> {
    await Promise.allSettled(this._hands.map((hand) => this._send(hand, { kind: "close", file })));
  }

  stop(): void {
    for (const hand of [...this._hands]) this._dismiss(hand, "the index is closing");
  }
}
