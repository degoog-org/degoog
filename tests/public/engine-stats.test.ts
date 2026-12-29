import { describe, expect, test } from "bun:test";
import { mergeEngineTimings, mergeScoredResults } from "../../src/client/utils/search/engine-stats/engine-stats";

describe("engine stats", () => {
  test("adds successful page counts per engine", () => {
    expect(
      mergeEngineTimings(
        [{ name: "Google", time: 100, resultCount: 10, status: "ok" }],
        [{ name: "Google", time: 80, resultCount: 8, status: "ok" }],
        2,
      ),
    ).toEqual([{ name: "Google", time: 180, resultCount: 18, status: "ok" }]);
  });

  test("two engines sharing a display name stay separate rows", () => {
    const merged = mergeEngineTimings(
      [
        { name: "Startpage", id: "store-startpage-engine", time: 100, resultCount: 10, status: "ok" },
        { name: "Startpage", id: "startpage-4get-engine", time: 90, resultCount: 6, status: "ok" },
      ],
      [
        { name: "Startpage", id: "store-startpage-engine", time: 50, resultCount: 5, status: "ok" },
      ],
      2,
    );
    expect(merged).toHaveLength(2);
    expect(merged.find((et) => et.id === "store-startpage-engine")?.resultCount).toBe(15);
    expect(merged.find((et) => et.id === "startpage-4get-engine")?.resultCount).toBe(6);
  });

  test("keeps previous count and records failed page", () => {
    expect(
      mergeEngineTimings(
        [{ name: "Google", time: 100, resultCount: 10, status: "ok" }],
        [
          {
            name: "Google",
            time: 80,
            resultCount: 0,
            status: "timeout",
            errorReason: "Engine timeout",
          },
        ],
        2,
      ),
    ).toEqual([
      {
        name: "Google",
        time: 180,
        resultCount: 10,
        status: "timeout",
        errorReason: "Engine timeout",
        httpStatus: undefined,
        failedPage: 2,
      },
    ]);
  });

  test("clears a page failure when that page is retried successfully", () => {
    expect(
      mergeEngineTimings(
        [
          {
            name: "Google",
            time: 180,
            resultCount: 10,
            status: "timeout",
            errorReason: "Engine timeout",
            failedPage: 2,
          },
        ],
        [{ name: "Google", time: 70, resultCount: 7, status: "ok" }],
        2,
      ),
    ).toEqual([
      {
        name: "Google",
        time: 250,
        resultCount: 17,
        status: "ok",
        errorReason: undefined,
        httpStatus: undefined,
        failedPage: undefined,
      },
    ]);
  });

  test("merges retried results by url", () => {
    expect(
      mergeScoredResults(
        [
          {
            title: "Old",
            url: "https://example.com",
            snippet: "Short",
            source: "Google",
            score: 1,
            sources: ["Google"],
          },
        ],
        [
          {
            title: "New",
            url: "https://example.com",
            snippet: "Longer snippet",
            source: "DuckDuckGo",
            score: 2,
            sources: ["DuckDuckGo"],
          },
        ],
      ),
    ).toEqual([
      {
        title: "New",
        url: "https://example.com",
        snippet: "Longer snippet",
        source: "DuckDuckGo",
        score: 2,
        sources: ["Google", "DuckDuckGo"],
      },
    ]);
  });

  test("a retried copy keeps the shown link's slash and stays apart from its http twin", () => {
    const row = (url: string, source: string) => ({
      title: url,
      url,
      snippet: "",
      source,
      score: 1,
      sources: [source],
    });
    const merged = mergeScoredResults(
      [row("https://example.com/docs/", "Google")],
      [row("https://example.com/docs", "Bing"), row("http://example.com/docs", "Brave")],
    );
    expect(merged.map((r) => [r.url, r.sources])).toEqual([
      ["https://example.com/docs/", ["Google", "Bing"]],
      ["http://example.com/docs", ["Brave"]],
    ]);
  });
});
