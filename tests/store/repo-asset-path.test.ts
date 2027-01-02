import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { mkdir, mkdtemp, rm, symlink, writeFile } from "fs/promises";
import { tmpdir } from "os";
import { join } from "path";
import {
  resolveRepoAssetPath,
  resolveScreenshotPath,
} from "../../src/server/extensions/store/asset-paths";

const REJECTED: [string, string, string][] = [
  ["a repoSlug that tries to escape the store dir", "../../../etc", "ssl/certs/ca.svg"],
  ["a repoSlug with a slash", "foo/bar", "logo.png"],
  ["traversal inside the relative path", "author-repo", "../../secret.png"],
  ["a non-image extension", "author-repo", "config.json"],
  ["a link to a file outside the repo", "author-repo", "outside.png"],
  ["a link to a file that isn't an image", "author-repo", "disguised.png"],
  ["a file that isn't there", "author-repo", "missing.png"],
];

const savedDataDir = process.env.DEGOOG_DATA_DIR;
let dataDir = "";

beforeAll(async () => {
  dataDir = await mkdtemp(join(tmpdir(), "degoog-repo-asset-"));
  process.env.DEGOOG_DATA_DIR = dataDir;
  const repo = join(dataDir, "store", "author-repo");
  const shots = join(repo, "themes", "x", "screenshots");
  await mkdir(shots, { recursive: true });
  await writeFile(join(dataDir, "secret.png"), "secret");
  await writeFile(join(repo, "config.json"), "{}");
  for (const dir of [repo, shots]) {
    await writeFile(join(dir, "logo.png"), "logo");
    await symlink(join(dataDir, "secret.png"), join(dir, "outside.png"));
    await symlink(join(repo, "config.json"), join(dir, "disguised.png"));
  }
});

afterAll(async () => {
  if (savedDataDir === undefined) delete process.env.DEGOOG_DATA_DIR;
  else process.env.DEGOOG_DATA_DIR = savedDataDir;
  await rm(dataDir, { recursive: true, force: true });
});

describe("store/resolveRepoAssetPath containment", () => {
  for (const [label, slug, rel] of REJECTED) {
    test(`rejects ${label}`, () => {
      expect(resolveRepoAssetPath(slug, rel)).toBeNull();
    });
  }

  test("resolves a normal asset within a valid repo slug", () => {
    expect(resolveRepoAssetPath("author-repo", "/logo.png")).toEndWith(join("author-repo", "logo.png"));
  });
});

describe("store/resolveScreenshotPath containment", () => {
  for (const [label, slug, file] of [...REJECTED, ["a picture outside the screenshots", "author-repo", "../../../logo.png"]]) {
    test(`rejects ${label}`, () => {
      expect(resolveScreenshotPath(slug, "themes/x", file)).toBeNull();
    });
  }

  test("resolves a screenshot of an item", () => {
    expect(resolveScreenshotPath("author-repo", "themes/x", "logo.png")).toEndWith(join("screenshots", "logo.png"));
  });
});
