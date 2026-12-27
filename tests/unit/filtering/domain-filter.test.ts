import { describe, test, expect, beforeEach, afterEach, afterAll } from "bun:test";
import { writeFile, unlink } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";

const settingsFile = join(tmpdir(), `degoog-df-settings-${Date.now()}.json`);
const listsFile = join(tmpdir(), `degoog-df-lists-${Date.now()}.json`);
const _originalSettingsFile = process.env.DEGOOG_SERVER_SETTINGS_FILE;
const _originalListsFile = process.env.DEGOOG_SEARCH_LISTS_FILE;
process.env.DEGOOG_SERVER_SETTINGS_FILE = settingsFile;
process.env.DEGOOG_SEARCH_LISTS_FILE = listsFile;

import {
  applyDomainReplacements,
  applyDomainScores,
  filterBlockedDomains,
} from "../../../src/server/utils/filtering/domain-filter";
import { writeDomainList } from "../../../src/server/utils/filtering/domain-lists";
import { clearServerSettingsCache } from "../../../src/server/utils/settings/server-settings";
import {
  INVALIDATE_SCOPE,
  publishInvalidate,
} from "../../../src/server/utils/cache/cache-valkey";
import type { ScoredResult } from "../../../src/shared/search-types";
import { splitScoreLine } from "../../../src/shared/settings/score-line";

const result = (url: string): ScoredResult =>
  ({ title: "t", url, snippet: "", source: "test", score: 1 }) as ScoredResult;

const seedSettings = async (settings: Record<string, unknown>): Promise<void> => {
  await writeFile(
    settingsFile,
    JSON.stringify({ wizard: true, instanceId: "test", settings }),
  );
  clearServerSettingsCache();
  await publishInvalidate(INVALIDATE_SCOPE.SERVER_SETTINGS);
};

const wipe = async (): Promise<void> => {
  await unlink(settingsFile).catch(() => {});
  await unlink(listsFile).catch(() => {});
  clearServerSettingsCache();
  await publishInvalidate(INVALIDATE_SCOPE.SERVER_SETTINGS);
};

beforeEach(wipe);
afterEach(wipe);
afterAll(() => {
  if (_originalSettingsFile === undefined) delete process.env.DEGOOG_SERVER_SETTINGS_FILE;
  else process.env.DEGOOG_SERVER_SETTINGS_FILE = _originalSettingsFile;
  if (_originalListsFile === undefined) delete process.env.DEGOOG_SEARCH_LISTS_FILE;
  else process.env.DEGOOG_SEARCH_LISTS_FILE = _originalListsFile;
});

describe("domain replacements", () => {
  const rewrites: [string, string, string, string][] = [
    [
      "rewrites the hostname of matching results and subdomains",
      "reddit.com -> redlib.example.com",
      "https://www.reddit.com/r/selfhosted/comments/1",
      "https://redlib.example.com/r/selfhosted/comments/1",
    ],
    [
      "keeps query and hash when only the hostname is swapped",
      "wikipedia.org -> wiki.example.com",
      "https://en.wikipedia.org/wiki/Test?x=1#A",
      "https://wiki.example.com/wiki/Test?x=1#A",
    ],
    [
      "sends matches to a fixed full URL target",
      "wikipedia.org -> https://wiki.example.com/viewer#wikipedia_en_all",
      "https://en.wikipedia.org/wiki/Test?x=1",
      "https://wiki.example.com/viewer#wikipedia_en_all",
    ],
    [
      "expands placeholders in a full URL target",
      "wikipedia.org -> https://viewer.example.com/go{{path}}{{query}}{{hash}}?host={{hostname}}",
      "https://en.wikipedia.org/wiki/Test?x=1#A",
      "https://viewer.example.com/go/wiki/Test?x=1#A?host=en.wikipedia.org",
    ],
    [
      "inherits the original protocol for scheme-less path targets",
      "wikipedia.org -> wiki.example.com/viewer#zim",
      "https://en.wikipedia.org/wiki/Test",
      "https://wiki.example.com/viewer#zim",
    ],
    [
      "ignores rules with a missing source or target",
      "wikipedia.org ->\n-> wiki.example.com",
      "https://en.wikipedia.org/wiki/Test",
      "https://en.wikipedia.org/wiki/Test",
    ],
    [
      "leaves results with an unparseable URL untouched",
      "wikipedia.org -> wiki.example.com",
      "not a url",
      "not a url",
    ],
  ];

  for (const [name, domainReplaceList, input, expected] of rewrites) {
    test(name, async () => {
      await seedSettings({ domainReplaceEnabled: true, domainReplaceList });

      const out = await applyDomainReplacements([
        result(input),
        result("https://example.org/page"),
      ]);

      expect(out[0].url).toBe(expected);
      expect(out[1].url).toBe("https://example.org/page");
    });
  }

  test("applies new format rules next to legacy ones and skips a broken rule", async () => {
    await seedSettings({
      domainReplaceEnabled: true,
      domainReplaceList: [
        JSON.stringify({ match: "^(unclosed", replace: "x.example" }),
        JSON.stringify({ match: "^(?!www\\.)(.*)\\.fandom\\.com$", replace: "antifandom.com/$1" }),
        "reddit.com -> redlib.example.com",
      ].join("\n"),
    });

    const out = await applyDomainReplacements([
      result("https://halo.fandom.com/wiki/Cortana"),
      result("https://old.reddit.com/r/x"),
    ]);

    expect(out.map((r) => r.url)).toEqual([
      "https://antifandom.com/halo/wiki/Cortana",
      "https://redlib.example.com/r/x",
    ]);
  });

  test("picks up list edits without a restart", async () => {
    await seedSettings({ domainReplaceEnabled: true, domainReplaceList: "" });

    const before = await applyDomainReplacements([
      result("https://www.reddit.com/r/selfhosted"),
    ]);
    expect(new URL(before[0].url).hostname).toBe("www.reddit.com");

    await writeDomainList("domainReplaceList", "reddit.com -> redlib.example.com");

    const after = await applyDomainReplacements([
      result("https://www.reddit.com/r/selfhosted"),
    ]);
    expect(new URL(after[0].url).hostname).toBe("redlib.example.com");
  });

  test("picks up block list edits without a restart", async () => {
    await seedSettings({ domainBlockEnabled: true, domainBlockList: "" });

    expect(await filterBlockedDomains([result("https://spam.example/x")])).toHaveLength(1);

    await writeDomainList("domainBlockList", "spam.example");

    expect(await filterBlockedDomains([result("https://spam.example/x")])).toHaveLength(0);
  });

  test("blocks domains listed in uBlock Origin syntax, subdomains included", async () => {
    await seedSettings({ domainBlockEnabled: true, domainBlockList: "" });
    await writeDomainList(
      "domainBlockList",
      [
        "! Title: Huge AI Blocklist",
        'duckduckgo.com,bing.com##a[href*="forkful.ai"]:upward(li):remove()',
        'google.com##a[href*="x.com/someartist"]:upward(2):remove()',
        "google.com##.YzCcne:remove()",
      ].join("\n"),
    );

    const out = await filterBlockedDomains([
      result("https://www.forkful.ai/a"),
      result("https://x.com/someartist"),
      result("https://example.org/page"),
    ]);

    expect(out.map((r) => new URL(r.url).hostname)).toEqual(["x.com", "example.org"]);
  });

  test("blocks hostname network filters but not data-href selector payloads", async () => {
    await seedSettings({ domainBlockEnabled: true, domainBlockList: "" });
    await writeDomainList(
      "domainBlockList",
      ['||ads.example.com^', 'google.com##a[data-href*="tracking.example"]'].join("\n"),
    );

    const out = await filterBlockedDomains([
      result("https://cdn.ads.example.com/banner"),
      result("https://tracking.example/page"),
      result("https://example.org/page"),
    ]);

    expect(out.map((r) => new URL(r.url).hostname)).toEqual([
      "tracking.example",
      "example.org",
    ]);
  });

  test("drops an unparseable regex entry instead of the whole list", async () => {
    await seedSettings({ domainBlockEnabled: true, domainBlockList: "" });
    await writeDomainList("domainBlockList", "/[unclosed/\nspam.example");

    const out = await filterBlockedDomains([
      result("https://spam.example/x"),
      result("https://ok.example/x"),
    ]);

    expect(out).toHaveLength(1);
    expect(new URL(out[0].url).hostname).toBe("ok.example");
  });
});

describe("domain scores", () => {
  test("drops an unparseable regex entry instead of the whole list", async () => {
    await seedSettings({ domainScoreEnabled: true, domainScoreList: "" });
    await writeDomainList("domainScoreList", "/[unclosed/|50\nboost.example|10");

    const out = await applyDomainScores([
      result("https://ok.example/x"),
      result("https://boost.example/x"),
    ]);

    expect(out.map((r) => [new URL(r.url).hostname, r.score])).toEqual([
      ["boost.example", 11],
      ["ok.example", 1],
    ]);
  });

  test("keeps an empty regex entry matching every host", async () => {
    await seedSettings({ domainScoreEnabled: true, domainScoreList: "" });
    await writeDomainList("domainScoreList", "//|10");

    const out = await applyDomainScores([result("https://ok.example/x")]);

    expect(out.map((r) => [new URL(r.url).hostname, r.score])).toEqual([
      ["ok.example", 11],
    ]);
  });

  test("matches a domain written with capital letters", async () => {
    await seedSettings({ domainScoreEnabled: true, domainScoreList: "" });
    await writeDomainList("domainScoreList", "Boost.Example|10");

    const out = await applyDomainScores([
      result("https://ok.example/x"),
      result("https://www.boost.example/x"),
    ]);

    expect(out.map((r) => [new URL(r.url).hostname, r.score])).toEqual([
      ["www.boost.example", 11],
      ["ok.example", 1],
    ]);
  });

  test("treats a lone slash as a domain, not a match-all regex", async () => {
    await seedSettings({ domainScoreEnabled: true, domainScoreList: "" });
    await writeDomainList("domainScoreList", "/|50\nBoost.Example.|10");

    const out = await applyDomainScores([
      result("https://ok.example/x"),
      result("https://boost.example/x"),
    ]);

    expect(out.map((r) => [new URL(r.url).hostname, r.score])).toEqual([
      ["boost.example", 11],
      ["ok.example", 1],
    ]);
  });

  test("scores regex patterns containing alternation pipes", async () => {
    await seedSettings({ domainScoreEnabled: true, domainScoreList: "" });
    await writeDomainList(
      "domainScoreList",
      "/\\.(edu|gov)$/|10\n/^(spam|junk)\\.example$/|-5",
    );

    const out = await applyDomainScores([
      result("https://spam.example/x"),
      result("https://ok.example/x"),
      result("https://mit.edu/x"),
      result("https://nasa.gov/x"),
    ]);

    expect(out.map((r) => [new URL(r.url).hostname, r.score])).toEqual([
      ["mit.edu", 11],
      ["nasa.gov", 11],
      ["ok.example", 1],
      ["spam.example", -4],
    ]);
  });

  test("does not treat a numeric alternation branch as the score", async () => {
    await seedSettings({ domainScoreEnabled: true, domainScoreList: "" });
    await writeDomainList("domainScoreList", "/foo|10|bar/|5");

    const out = await applyDomainScores([
      result("https://ok.example/x"),
      result("https://bar.example/x"),
    ]);

    expect(out.map((r) => [new URL(r.url).hostname, r.score])).toEqual([
      ["bar.example", 6],
      ["ok.example", 1],
    ]);
  });

  test("splits domain score lines on the last separator", () => {
    expect(splitScoreLine("/\\.(edu|gov)$/|10")).toEqual(["/\\.(edu|gov)$/", "10"]);
    expect(splitScoreLine("example.com | -3")).toEqual(["example.com", "-3"]);
    expect(splitScoreLine("example.com")).toEqual(["example.com", ""]);
  });
});
