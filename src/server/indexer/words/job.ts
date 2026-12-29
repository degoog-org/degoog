import { readdirSync, rmSync } from "fs";
import { join } from "path";
import { mergeSources } from "./merge";
import { RunWriter } from "./runs";
import type { MergeSource, WordState, WordWarehouse } from "./types";

export const FRESH_PAGES_LIMIT = 5_000;
const PAGES_PER_READ = 1_000;
const WORK_SLICE_MS = 50;
const SWALLOWED_BY = 4;
const STALE_SHARE = 1.25;
const RUNS_PREFIX = "words-";

export type WordTask = "build" | "compact";

export interface JobReport {
  task: WordTask;
  pages: number;
  seconds: number;
}

export const nextTask = (state: WordState): WordTask | null => {
  if (!state.ready || state.buildAsked > 0) return "build";
  return state.freshPages >= FRESH_PAGES_LIMIT ? "compact" : null;
};

export const isOutOfStep = ({ listed, fresh, saved }: Record<"listed" | "fresh" | "saved", number>): boolean =>
  listed > saved * STALE_SHARE + FRESH_PAGES_LIMIT || listed + fresh < saved;

export const segmentsToMerge = (state: WordState): number[] => {
  const chosen: number[] = [];
  let weight = state.freshPages;
  for (const segment of [...state.segments].sort((a, b) => a.pages - b.pages)) {
    if (segment.pages > weight * SWALLOWED_BY) break;
    chosen.push(segment.id);
    weight += segment.pages;
  }
  return chosen;
};

const _clearLeftovers = (dir: string): void => {
  let names: string[] = [];
  try {
    names = readdirSync(dir);
  } catch (err) {
    if ((err as NodeJS.ErrnoException).code !== "ENOENT") throw err;
  }
  for (const name of names) {
    if (name.startsWith(RUNS_PREFIX)) rmSync(join(dir, name), { recursive: true, force: true });
  }
};

const _breather = (restShare: number): (() => Promise<void> | null) => {
  let since = performance.now();
  return () => {
    const worked = performance.now() - since;
    if (worked < WORK_SLICE_MS) return null;
    return Bun.sleep(worked * restShare).then(() => {
      since = performance.now();
    });
  };
};

const _build = async (
  warehouse: WordWarehouse,
  state: WordState,
  dir: string,
  breathe: () => Promise<void> | null,
): Promise<number> => {
  const id = Date.now();
  const generation = await warehouse.nextGeneration();
  const runs = new RunWriter(join(dir, `${RUNS_PREFIX}${id}`));
  let sources: MergeSource[] = [];
  try {
    let maxPage = 0;
    for (;;) {
      const pages = await warehouse.pagesAfter(maxPage, PAGES_PER_READ);
      if (pages.length === 0) break;
      for (const page of pages) {
        runs.add(page);
        await breathe();
      }
      maxPage = pages[pages.length - 1].id;
    }
    const retired = state.segments.map((s) => s.id);
    if (maxPage === 0) {
      await warehouse.publish({ segment: null, retired, generation, buildAnswered: state.buildAsked });
      return 0;
    }
    sources = runs.sources();
    const sink = await warehouse.sink(id);
    const { blockBytes } = warehouse;
    const merged = await mergeSources(sources, sink, { id, blockBytes, mayRepeat: false, breathe });
    await sink.close();
    await warehouse.publish({
      segment: { ...merged, maxPage, typicalLength: runs.typicalLength },
      retired,
      generation,
      buildAnswered: state.buildAsked,
    });
    return merged.pages;
  } catch (err) {
    await warehouse.discard(id).catch(() => {});
    throw err;
  } finally {
    for (const source of sources) source.close();
    runs.remove();
  }
};

const _compact = async (
  warehouse: WordWarehouse,
  breathe: () => Promise<void> | null,
): Promise<number> => {
  const id = Date.now();
  const generation = await warehouse.nextGeneration();
  const state = await warehouse.state();
  const swallowed = segmentsToMerge(state);
  const sources: MergeSource[] = [];
  try {
    sources.push(await warehouse.freshSource(generation));
    for (const segment of swallowed) sources.push(...(await warehouse.segmentSources(segment)));
    const sink = await warehouse.sink(id);
    const { blockBytes } = warehouse;
    const merged = await mergeSources(sources, sink, { id, blockBytes, mayRepeat: true, breathe });
    await sink.close();
    await warehouse.publish({
      segment: { ...merged, maxPage: state.maxPage },
      retired: swallowed,
      generation,
    });
    return merged.pages;
  } catch (err) {
    await warehouse.discard(id).catch(() => {});
    throw err;
  } finally {
    for (const source of sources) source.close();
  }
};

export const runWordJob = async (
  warehouse: WordWarehouse,
  dir: string,
  restShare: number,
): Promise<JobReport | null> => {
  if (!(await warehouse.acquire())) return null;
  try {
    _clearLeftovers(dir);
    await warehouse.sweep();
    const state = await warehouse.state();
    const task = nextTask(state);
    if (!task) return null;
    const started = performance.now();
    const breathe = _breather(restShare);
    const pages =
      task === "build"
        ? await _build(warehouse, state, dir, breathe)
        : await _compact(warehouse, breathe);
    return { task, pages, seconds: (performance.now() - started) / 1000 };
  } finally {
    await warehouse.release();
  }
};
