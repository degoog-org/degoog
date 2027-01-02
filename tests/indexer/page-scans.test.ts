import { describe, expect, test } from "bun:test";
import { PageScans, type CheckRequest, type PageSource, type PickRequest, type ScanRequest } from "../../src/server/indexer/pages/scan";
import { PageSet } from "../../src/server/indexer/pages/page-set";

const _source = (
  lists: Record<string, number[] | null>,
  segments: () => number[] | null = () => [1],
): { source: PageSource; looks: (ScanRequest | CheckRequest)[] } => {
  const looks: (ScanRequest | CheckRequest)[] = [];
  const source: PageSource = {
    lanes: 2,
    lastId: async () => 50_000,
    segments: async () => segments(),
    queries: async () => [],
    pick: async ({ piece, lastId, lane }: PickRequest) => {
      const pages = lists[piece.text];
      if (pages === null) return lane === 0 ? null : PageSet.upTo(lastId).bits;
      const set = PageSet.upTo(lastId);
      for (const id of pages ?? []) set.add(id);
      return set.bits;
    },
    look: async (request) => {
      looks.push(request);
      return request.op === "check" ? request.ids : [];
    },
  };
  return { source, looks };
};

const _find = (needle: string, source: PageSource): Promise<number[]> =>
  new PageScans().find(needle, needle, source).then(({ pages }) => pages);

describe("searching the index in settings", () => {
  test("only opens pages that hold every word", async () => {
    const { source } = _source({ docker: [1, 9, 40_000], compose: [9, 40_000, 41_000] });
    expect(await _find(" docker compose", source)).toEqual([9, 40_000]);
  });

  test("leans on the other words when one has too many pages to list", async () => {
    const { source, looks } = _source({ wiki: null, thermo: [7] });
    expect(await _find("/wiki/thermo", source)).toEqual([7]);
    expect(looks.every(({ op }) => op === "check")).toBe(true);
  });

  test("reads every page when no word has a full list", async () => {
    const { source, looks } = _source({ wiki: null });
    await _find("wiki", source);
    expect(looks.map(({ op }) => op)).toEqual(["scan"]);
  });

  test("reads every page when the word lists keep changing or aren't there", async () => {
    let id = 0;
    for (const segments of [() => [id++], () => null]) {
      const { source, looks } = _source({ linux: [3] }, segments);
      await _find("linux", source);
      expect(looks.map(({ op }) => op)).toEqual(["scan"]);
    }
  });
});
