import { describe, expect, test } from "bun:test";
import { workersFor } from "../../src/server/indexer/reads/read-pool";

describe("indexer/read-pool", () => {
  test.each([
    [4, 12, 4],
    [16, 12, 11],
    [4, 4, 3],
    [4, 2, 1],
    [4, 1, 1],
    [1, 12, 1],
  ])("asking for %i workers on %i cores gives %i", (wanted, cores, given) => {
    expect(workersFor(wanted, cores)).toBe(given);
  });
});
