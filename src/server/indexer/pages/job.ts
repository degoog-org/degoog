export const PACK_FROM = 1_000;
const PAGES_PER_BATCH = 1_000;

export interface PageReport {
  task: "compress" | "uncompress";
  pages: number;
  seconds: number;
  isCut: boolean;
}

export type HoldWrites = (run: () => Promise<void>) => Promise<void>;

export interface PageMover {
  acquire(): Promise<boolean>;
  release(): Promise<void>;
  close(): Promise<void>;
  start(isPacking: boolean): Promise<void>;
  move(isPacking: boolean, after: number, limit: number): Promise<{ moved: number; last: number }>;
  finish(isPacking: boolean): Promise<void>;
  tidy(): Promise<void>;
}

export const runPageJob = async (
  mover: PageMover,
  isPacking: boolean,
  restShare: number,
  holdWrites: HoldWrites,
  isUnwanted: () => boolean = () => false,
): Promise<PageReport | null> => {
  if (!(await mover.acquire())) return null;
  try {
    const started = performance.now();
    await holdWrites(() => mover.start(isPacking));
    let pages = 0;
    const report = (isCut: boolean): PageReport => ({
      task: isPacking ? "compress" : "uncompress",
      pages,
      seconds: (performance.now() - started) / 1000,
      isCut,
    });
    for (let after = 0; ;) {
      const since = performance.now();
      const { moved, last } = await mover.move(isPacking, after, PAGES_PER_BATCH);
      pages += moved;
      if (moved < PAGES_PER_BATCH) break;
      after = last;
      await Bun.sleep((performance.now() - since) * restShare);
      if (isUnwanted()) return report(true);
    }
    await holdWrites(() => mover.finish(isPacking));
    await mover.tidy();
    return report(false);
  } finally {
    await mover.release();
  }
};
