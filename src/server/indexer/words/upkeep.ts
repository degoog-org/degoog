import { join } from "path";
import { getAdapter } from "../db/factory";
import { discoverTypes } from "../db/lifecycle";
import { mutexFor } from "../queue/locks";
import { createMutex, type RunExclusive } from "../../utils/cache/mutex";
import { indexerTmpDir } from "../../utils/paths";
import { logger } from "../../utils/logger";
import { getCompression } from "../config/compression";
import { wipeStatsCache } from "../store/stats";
import type { UpkeepReport, UpkeepTask, WordJobMessage, WordJobReply, WordJobTarget } from "./job-worker";

const REST_SHARE = 1;
const GONE_WITHIN_MS = 5_000;
const RETRY_AFTER_MS = 10 * 60_000;
const CHECK_SWITCH_MS = 2_000;

let _worker: Worker | null = null;
let _abandon: ((reason: Error) => void) | null = null;
let _pass: Promise<void> | null = null;
let _isAskedAgain = false;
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
  task: UpkeepTask = "words",
  hold: RunExclusive = createMutex(),
  isUnwanted: () => Promise<boolean> = async () => false,
): Promise<UpkeepReport | null> =>
  new Promise<UpkeepReport | null>((resolve, reject) => {
    const worker = new Worker(new URL("./job-worker.ts", import.meta.url).href);
    (worker as Worker & { unref(): void }).unref();
    _worker = worker;
    _abandon = reject;
    let letGo = (): void => {};
    let isGone = false;
    const checks = setInterval(() => {
      isUnwanted().then(
        (unwanted) => {
          if (unwanted && !isGone) worker.postMessage("unwanted");
        },
        (err) => logger.warn("indexer", "could not check if the index should still be compressed", err),
      );
    }, CHECK_SWITCH_MS);
    worker.addEventListener("close", () => {
      isGone = true;
      clearInterval(checks);
      letGo();
    }, { once: true });
    worker.onmessage = (event: MessageEvent<WordJobReply>) => {
      if ("holdWrites" in event.data) {
        if (!event.data.holdWrites) return letGo();
        void hold(async () => {
          if (isGone) return;
          const done = new Promise<void>((free) => (letGo = free));
          worker.postMessage("held");
          await done;
        });
        return;
      }
      letGo();
      if ("error" in event.data) reject(new Error(event.data.error));
      else resolve(event.data.report);
    };
    worker.onerror = (event) => reject(new Error(event.message));
    worker.postMessage({ target, dir, restShare, task } satisfies WordJobMessage);
  }).finally(async () => {
    const worker = _worker;
    _worker = null;
    _abandon = null;
    if (worker) await _dismiss(worker);
  });

const _attempt = async (
  type: string,
  task: UpkeepTask,
  due: () => Promise<WordJobTarget | null>,
  isUnwanted?: () => Promise<boolean>,
): Promise<boolean> => {
  const name = `${type} ${task}`;
  if (_stopping || Date.now() - (_failedAt.get(name) ?? 0) < RETRY_AFTER_MS) return false;
  try {
    const target = await due();
    if (!target || _stopping) return false;
    const report = await runInWorker(target, join(indexerTmpDir(), type), REST_SHARE, task, mutexFor(type), isUnwanted);
    _failedAt.delete(name);
    if (!report) return false;
    wipeStatsCache();
    const isCut = "isCut" in report && report.isCut;
    logger.info(
      "indexer",
      `upkeep for type=${type}: ${report.task} of ${report.pages} pages ${isCut ? "stopped halfway after" : "took"} ${report.seconds.toFixed(1)}s`,
    );
    return isCut;
  } catch (err) {
    if (_stopping) return false;
    _failedAt.set(name, Date.now());
    logger.warn("indexer", `upkeep for type=${type} failed at ${task}, trying again later`, err);
    return false;
  }
};

const _keepUp = async (type: string): Promise<void> => {
  await _attempt(type, "words", () => getAdapter().wordJob(type));
  let isCut = true;
  while (isCut && !_stopping) {
    const { isCompressed } = await getCompression();
    isCut = await _attempt(
      type,
      isCompressed ? "compress" : "uncompress",
      () => getAdapter().pageJob(type, isCompressed),
      async () => (await getCompression()).isCompressed !== isCompressed,
    );
  }
};

export const wordPass = (): Promise<void> => {
  _stopping = false;
  if (_pass) {
    _isAskedAgain = true;
    return _pass;
  }
  _pass = (async () => {
    do {
      _isAskedAgain = false;
      for (const type of discoverTypes()) {
        if (_stopping) return;
        await _keepUp(type);
      }
    } while (_isAskedAgain);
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
