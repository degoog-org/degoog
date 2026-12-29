import { availableParallelism } from "os";
import type { UrlRow } from "../types/adapter";
import { getIndexerConfig } from "../config/load";
import { logger } from "../../utils/logger";
import type { ReadJob, ReadMessage, ReadReply, ReadResult, ReadTarget } from "./read-worker";

interface Waiting {
  resolve: (rows: ReadResult) => void;
  reject: (err: Error) => void;
}

interface Hand {
  worker: Worker;
  waiting: Map<number, Waiting>;
}

type Unsent = ReadMessage extends infer M ? (M extends { id: number } ? Omit<M, "id"> : never) : never;

const DEFAULT_WORKERS = 4;

export const workersFor = (wanted: number, cores = availableParallelism()): number =>
  Math.max(1, Math.min(wanted, cores - 1));

export class ReadPool {
  private readonly _hands: Hand[] = [];
  private _nextId = 1;
  private _size = workersFor(DEFAULT_WORKERS);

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

  private _send(hand: Hand, message: Unsent): Promise<ReadResult> {
    const id = this._nextId++;
    return new Promise((resolve, reject) => {
      hand.waiting.set(id, { resolve, reject });
      hand.worker.postMessage({ ...message, id });
    });
  }

  private _shrinkTo(size: number): void {
    const idle = this._hands.filter((h) => h.waiting.size === 0);
    for (const hand of idle.slice(0, Math.max(0, this._hands.length - size))) {
      this._dismiss(hand, "fewer search workers wanted");
    }
  }

  private async _followSetting(): Promise<void> {
    try {
      this._size = workersFor((await getIndexerConfig()).searchWorkers);
      this._shrinkTo(this._size);
    } catch (err) {
      logger.warn("indexer", "could not read how many search workers to use", err);
    }
  }

  get lanes(): number {
    return Math.max(1, this._size - 1);
  }

  read<Result extends ReadResult = UrlRow[] | null>(job: ReadJob): Promise<Result> {
    void this._followSetting();
    const idle = this._hands.find((h) => h.waiting.size === 0);
    const hand =
      idle ??
      (this._hands.length < this._size
        ? this._hire()
        : this._hands.reduce((a, b) => (b.waiting.size < a.waiting.size ? b : a)));
    return this._send(hand, { kind: "read", job }) as Promise<Result>;
  }

  async forget(target: ReadTarget): Promise<void> {
    await Promise.allSettled(this._hands.map((hand) => this._send(hand, { kind: "close", target })));
  }

  stop(): void {
    for (const hand of [...this._hands]) this._dismiss(hand, "the index is closing");
  }
}
