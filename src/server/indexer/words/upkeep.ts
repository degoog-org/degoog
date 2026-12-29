import { join } from "path";
import { getAdapter } from "../db/factory";
import { discoverTypes } from "../db/lifecycle";
import { indexerTmpDir } from "../../utils/paths";
import { logger } from "../../utils/logger";
import type { WordJobMessage, WordJobReply, WordJobTarget } from "./job-worker";
import type { JobReport } from "./job";

const REST_SHARE = 1;
const GONE_WITHIN_MS = 5_000;
const RETRY_AFTER_MS = 10 * 60_000;

let _worker: Worker | null = null;
let _abandon: ((reason: Error) => void) | null = null;
let _pass: Promise<void> | null = null;
let _stopping = false;
const _failedAt = new Map<string, number>();

const _dismiss = (worker: Worker): Promise<void> =>
  new Promise((resolve) => {
    const deadline = setTimeout(resolve, GONE_WITHIN_MS);
    const gone = (): void => {
      clearTimeout(deadline);
      resolve();
    };
    worker.addEventListener("close", gone, { once: true });
    worker.terminate();
  });

export const runInWorker = (
  target: WordJobTarget,
  dir: string,
  restShare = REST_SHARE,
): Promise<JobReport | null> =>
  new Promise<JobReport | null>((resolve, reject) => {
    const worker = new Worker(new URL("./job-worker.ts", import.meta.url).href);
    (worker as Worker & { unref(): void }).unref();
    _worker = worker;
    _abandon = reject;
    worker.onmessage = (event: MessageEvent<WordJobReply>) => {
      if ("error" in event.data) reject(new Error(event.data.error));
      else resolve(event.data.report);
    };
    worker.onerror = (event) => reject(new Error(event.message));
    worker.postMessage({ target, dir, restShare } satisfies WordJobMessage);
  }).finally(async () => {
    const worker = _worker;
    _worker = null;
    _abandon = null;
    if (worker) await _dismiss(worker);
  });

const _keepUp = async (type: string): Promise<void> => {
  if (Date.now() - (_failedAt.get(type) ?? 0) < RETRY_AFTER_MS) return;
  try {
    const target = await getAdapter().wordJob(type);
    if (!target || _stopping) return;
    const report = await runInWorker(target, join(indexerTmpDir(), type));
    _failedAt.delete(type);
    if (!report) return;
    logger.info(
      "indexer",
      `word lists for type=${type}: ${report.task} of ${report.pages} pages took ${report.seconds.toFixed(1)}s`,
    );
  } catch (err) {
    if (_stopping) return;
    _failedAt.set(type, Date.now());
    logger.warn("indexer", `word lists for type=${type} not updated, trying again later`, err);
  }
};

export const wordPass = (): Promise<void> => {
  _stopping = false;
  _pass ??= (async () => {
    for (const type of discoverTypes()) {
      if (_stopping) return;
      await _keepUp(type);
    }
  })().finally(() => {
    _pass = null;
  });
  return _pass;
};

export const stopWordUpkeep = async (): Promise<void> => {
  _stopping = true;
  _abandon?.(new Error("degoog is stopping"));
  await _pass;
};
