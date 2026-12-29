import { afterAll, beforeAll, beforeEach, describe, expect, test } from "bun:test";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "fs";
import { tmpdir } from "os";
import { join } from "path";
import {
  addRepo,
  getRepos,
  getReposStatus,
  refreshAllRepos,
  refreshRepo,
  removeRepo,
} from "../../src/server/extensions/store/repo-ops";
import { runStoreExclusive } from "../../src/server/extensions/store/store-lock";
import { ExtensionStoreType } from "../../src/server/types/extension";

const REPO_URL = "https://example.com/acme/ext.git";
const OFFICIAL_URL = "https://github.com/degoog-org/official-extensions.git";

const savedDataDir = process.env.DEGOOG_DATA_DIR;
let root = "";
let work = "";
let origin = "";
let clone = "";

const git = (cwd: string, ...args: string[]): string => {
  const p = Bun.spawnSync(
    ["git", "-c", "user.name=t", "-c", "user.email=t@t", "-c", "init.defaultBranch=main", ...args],
    { cwd },
  );
  if (p.exitCode !== 0) throw new Error(`git ${args.join(" ")}: ${p.stderr.toString()}`);
  return p.stdout.toString().trim();
};

const commitPackage = (name: string, extra: Record<string, unknown> = {}): void => {
  writeFileSync(join(work, "package.json"), JSON.stringify({ name, ...extra }));
  git(work, "add", ".");
  git(work, "commit", "-qm", name);
};

const repoEntry = (over: Record<string, unknown> = {}) => ({
  url: REPO_URL,
  localPath: "acme-ext",
  addedAt: "2020-01-01T00:00:00.000Z",
  lastFetched: "2020-01-01T00:00:00.000Z",
  name: "Acme v1",
  description: "",
  error: null,
  repoImage: null,
  ...over,
});

const writeRepos = (data: { repos: unknown[]; installed?: unknown[] }): void =>
  writeFileSync(
    join(process.env.DEGOOG_DATA_DIR!, "repos.json"),
    JSON.stringify({ installed: [], ...data }),
  );

const readRepos = () =>
  JSON.parse(readFileSync(join(process.env.DEGOOG_DATA_DIR!, "repos.json"), "utf8")) as {
    repos: ReturnType<typeof repoEntry>[];
    installed: unknown[];
  };

beforeAll(() => {
  root = mkdtempSync(join(tmpdir(), "degoog-repo-ops-"));
});

afterAll(() => {
  rmSync(root, { recursive: true, force: true });
  if (savedDataDir === undefined) delete process.env.DEGOOG_DATA_DIR;
  else process.env.DEGOOG_DATA_DIR = savedDataDir;
});

beforeEach(() => {
  const run = mkdtempSync(join(root, "run-"));
  process.env.DEGOOG_DATA_DIR = join(run, "data");
  mkdirSync(join(process.env.DEGOOG_DATA_DIR, "store"), { recursive: true });
  work = join(run, "work");
  origin = join(run, "origin.git");
  clone = join(process.env.DEGOOG_DATA_DIR, "store", "acme-ext");
  mkdirSync(work);
  git(work, "init", "-q");
  commitPackage("Acme v1", { description: "first", "repo-image": "one.png" });
  git(work, "branch", "develop");
  git(run, "clone", "-q", "--bare", work, origin);
  git(work, "remote", "add", "origin", origin);
  git(run, "clone", "-q", "--depth", "1", `file://${origin}`, clone);
  writeRepos({ repos: [repoEntry()] });
});

const pushNewVersion = (name: string, extra: Record<string, unknown> = {}): void => {
  commitPackage(name, extra);
  git(work, "push", "-q", "origin", "main");
};

describe("refreshing a repo", () => {
  test("fetches, resets to origin and reloads the package metadata", async () => {
    pushNewVersion("Acme v2", { description: "second", "repo-image": "two.png" });
    await refreshRepo(REPO_URL);

    const [repo] = readRepos().repos;
    expect(repo).toMatchObject({ name: "Acme v2", description: "second", repoImage: "two.png", error: null });
    expect(repo.lastFetched).not.toBe("2020-01-01T00:00:00.000Z");
    expect(git(clone, "rev-parse", "HEAD")).toBe(git(work, "rev-parse", "HEAD"));
  });

  test("a refresh that moves HEAD prunes the objects of the replaced commit", async () => {
    const replaced = git(clone, "rev-parse", "HEAD");
    pushNewVersion("Acme v2");
    await refreshRepo(REPO_URL);

    const probe = Bun.spawnSync(["git", "-C", clone, "cat-file", "-e", replaced]);
    expect(probe.exitCode).not.toBe(0);
    expect(git(clone, "status", "--porcelain")).toBe("");
    expect(readRepos().repos[0]).toMatchObject({ name: "Acme v2", error: null });
  });

  test("a refresh with no upstream change leaves unreachable objects alone", async () => {
    await refreshRepo(REPO_URL);
    const loose = Bun.spawnSync(["git", "-C", clone, "hash-object", "-w", "--stdin"], {
      stdin: Buffer.from("orphan"),
    });
    const orphan = loose.stdout.toString().trim();
    await refreshRepo(REPO_URL);

    const probe = Bun.spawnSync(["git", "-C", clone, "cat-file", "-e", orphan]);
    expect(probe.exitCode).toBe(0);
    expect(readRepos().repos[0]).toMatchObject({ name: "Acme v1", error: null });
  });

  test("a clone advanced before pruning existed is cleaned on the next no-op refresh", async () => {
    const replaced = git(clone, "rev-parse", "HEAD");
    pushNewVersion("Acme v2");
    git(clone, "fetch", "-q", "--depth", "1", "origin", "+main:refs/remotes/origin/main");
    git(clone, "reset", "-q", "--hard", "origin/main");
    await refreshRepo(REPO_URL);

    const probe = Bun.spawnSync(["git", "-C", clone, "cat-file", "-e", replaced]);
    expect(probe.exitCode).not.toBe(0);
    expect(readRepos().repos[0]).toMatchObject({ name: "Acme v2", error: null });
  });

  test("refs left on an untracked branch are dropped so their objects can be pruned", async () => {
    git(clone, "fetch", "-q", "--depth", "1", "origin", "+develop:refs/remotes/origin/develop");
    const leftover = git(clone, "rev-parse", "origin/develop");
    pushNewVersion("Acme v2");
    await refreshRepo(REPO_URL);

    expect(git(clone, "for-each-ref", "--format=%(refname)")).toBe(
      "refs/heads/main\nrefs/remotes/origin/main",
    );
    const probe = Bun.spawnSync(["git", "-C", clone, "cat-file", "-e", leftover]);
    expect(probe.exitCode).not.toBe(0);
  });

  test("a prune interrupted after the reflog expiry is retried on the next refresh", async () => {
    const replaced = git(clone, "rev-parse", "HEAD");
    pushNewVersion("Acme v2");
    git(clone, "fetch", "-q", "--depth", "1", "origin", "+main:refs/remotes/origin/main");
    git(clone, "reset", "-q", "--hard", "origin/main");
    git(clone, "reflog", "expire", "--expire=now", "--all");
    const marker = join(clone, ".git", "degoog-prune-pending");
    writeFileSync(marker, "");
    const twoHoursAgo = new Date(Date.now() - 2 * 60 * 60_000);
    utimesSync(marker, twoHoursAgo, twoHoursAgo);
    await refreshRepo(REPO_URL);

    const probe = Bun.spawnSync(["git", "-C", clone, "cat-file", "-e", replaced]);
    expect(probe.exitCode).not.toBe(0);
    expect(existsSync(marker)).toBe(false);
  });

  test("a prune that failed recently is not retried until the backoff passes", async () => {
    const replaced = git(clone, "rev-parse", "HEAD");
    const marker = join(clone, ".git", "degoog-prune-pending");
    writeFileSync(marker, "");
    pushNewVersion("Acme v2");
    await refreshRepo(REPO_URL);

    const probe = Bun.spawnSync(["git", "-C", clone, "cat-file", "-e", replaced]);
    expect(probe.exitCode).toBe(0);
    expect(existsSync(marker)).toBe(true);
    expect(readRepos().repos[0]).toMatchObject({ name: "Acme v2", error: null });
  });

  test("missing package fields keep the old name and description but drop the image", async () => {
    writeRepos({ repos: [repoEntry({ description: "kept", repoImage: "old.png" })] });
    writeFileSync(join(work, "package.json"), JSON.stringify({}));
    git(work, "commit", "-qam", "bare");
    git(work, "push", "-q", "origin", "main");
    await refreshRepo(REPO_URL);

    expect(readRepos().repos[0]).toMatchObject({ name: "Acme v1", description: "kept", repoImage: null });
  });

  test("an unknown url is refused", async () => {
    await expect(refreshRepo("https://example.com/nope/nope.git")).rejects.toThrow(
      "Repository not found.",
    );
  });

  test("a broken remote records a sanitized error and keeps lastFetched", async () => {
    git(clone, "remote", "set-url", "origin", join(root, "does-not-exist.git"));
    await refreshRepo(REPO_URL);

    const [repo] = readRepos().repos;
    expect(repo.error).toBeString();
    expect(repo.error).not.toContain(process.env.DEGOOG_DATA_DIR!);
    expect(repo.error).not.toContain(root);
    expect(repo.lastFetched).toBe("2020-01-01T00:00:00.000Z");
  });

  test("a stale shallow.lock is cleared and the fetch retried", async () => {
    pushNewVersion("Acme v3");
    writeFileSync(join(clone, ".git", "shallow.lock"), "");
    await refreshRepo(REPO_URL);

    expect(readRepos().repos[0]).toMatchObject({ name: "Acme v3", error: null });
    expect(existsSync(join(clone, ".git", "shallow.lock"))).toBe(false);
  });

  test("a clone left on the beta branch is moved back to main", async () => {
    git(clone, "fetch", "-q", "--depth", "1", "origin", "+develop:refs/remotes/origin/develop");
    git(clone, "checkout", "-q", "-B", "develop", "origin/develop");
    pushNewVersion("Acme main");
    await refreshRepo(REPO_URL);

    expect(git(clone, "rev-parse", "--abbrev-ref", "HEAD")).toBe("main");
    expect(readRepos().repos[0].name).toBe("Acme main");
  });

  test("refresh all reports progress per repo and collects errors", async () => {
    writeRepos({
      repos: [repoEntry(), repoEntry({ url: "https://example.com/acme/gone.git", localPath: "gone" })],
    });
    const phases: string[] = [];
    const results = await refreshAllRepos((p) => phases.push(`${p.i}/${p.total} ${p.phase}`));

    expect(phases.filter((p) => p.startsWith("1/2"))).toEqual(["1/2 start", "1/2 ok"]);
    expect(phases.filter((p) => p.startsWith("2/2"))).toEqual(["2/2 start", "2/2 failed"]);
    expect(results[0]).toEqual({ url: REPO_URL, error: null });
    expect(results[1].error).toBeString();
  });

  test("refresh all overlaps repos but never exceeds the parallel cap", async () => {
    const total = 8;
    const repos = Array.from({ length: total }, (_, i) => {
      const localPath = `acme-${i}`;
      git(root, "clone", "-q", "--depth", "1", `file://${origin}`, join(clone, "..", localPath));
      return repoEntry({ url: `https://example.com/acme/${i}.git`, localPath });
    });
    writeRepos({ repos });
    pushNewVersion("Acme v2");
    let active = 0;
    let peak = 0;
    const results = await refreshAllRepos((p) => {
      active += p.phase === "start" ? 1 : -1;
      peak = Math.max(peak, active);
    });

    expect(peak).toBe(6);
    expect(results).toEqual(repos.map((r) => ({ url: r.url, error: null })));
    expect(readRepos().repos.every((r) => r.name === "Acme v2")).toBe(true);
  });

  describe("fetching only when there is something new", () => {
    let fetches = "";

    const countFetches = (): number =>
      existsSync(fetches) ? readFileSync(fetches, "utf8").trim().split("\n").length : 0;

    beforeEach(() => {
      fetches = join(work, "..", "fetches");
      const uploadPack = join(work, "..", "counting-upload-pack.sh");
      writeFileSync(
        uploadPack,
        `#!/bin/sh\n[ "$GIT_PROTOCOL" = "version=2" ] && echo fetch >> "${fetches}"\nexec git-upload-pack "$@"\n`,
        { mode: 0o755 },
      );
      git(clone, "config", "remote.origin.uploadpack", uploadPack);
      git(clone, "config", "protocol.version", "2");
      writeRepos({ repos: [repoEntry({ lastFetched: new Date(Date.now() - 60_000).toISOString() })] });
    });

    test("nothing new upstream means no fetch, and the repo still counts as refreshed", async () => {
      const before = readRepos().repos[0].lastFetched;
      expect(await refreshAllRepos()).toEqual([{ url: REPO_URL, error: null }]);

      expect(countFetches()).toBe(0);
      expect(readRepos().repos[0].lastFetched > before).toBe(true);
    });

    test("a commit published after a fetch one minute ago is fetched", async () => {
      pushNewVersion("Acme v2");
      await refreshAllRepos();

      expect(countFetches()).toBe(1);
      expect(readRepos().repos[0].name).toBe("Acme v2");
    });

    test("a rewritten upstream branch is fetched", async () => {
      writeFileSync(join(work, "package.json"), JSON.stringify({ name: "Acme rewritten" }));
      git(work, "commit", "-qa", "--amend", "-m", "rewritten");
      git(work, "push", "-qf", "origin", "main");
      await refreshAllRepos();

      expect(readRepos().repos[0]).toMatchObject({ name: "Acme rewritten", error: null });
    });

    test("a reset that never happened is repaired without a fetch", async () => {
      pushNewVersion("Acme v2");
      git(clone, "fetch", "-q", "--depth", "1", "origin", "+main:refs/remotes/origin/main");
      rmSync(fetches, { force: true });
      await refreshAllRepos();

      expect(countFetches()).toBe(0);
      expect(readRepos().repos[0].name).toBe("Acme v2");
      expect(git(clone, "rev-parse", "HEAD")).toBe(git(work, "rev-parse", "HEAD"));
    });

    test("a repo that failed last time recovers without a fetch when nothing is new", async () => {
      writeRepos({ repos: [repoEntry({ error: "Fetch timed out" })] });
      await refreshAllRepos();

      expect(countFetches()).toBe(0);
      expect(readRepos().repos[0].error).toBeNull();
    });

    test("a failed check shows an error without a fetch and recovers on the next refresh", async () => {
      const uploadPack = git(clone, "config", "remote.origin.uploadpack");
      const calls = join(work, "..", "calls");
      const refusing = join(work, "..", "refusing-upload-pack.sh");
      writeFileSync(refusing, `#!/bin/sh\necho call >> "${calls}"\nexit 1\n`, { mode: 0o755 });
      pushNewVersion("Acme v2");
      git(clone, "config", "remote.origin.uploadpack", refusing);
      await refreshAllRepos();

      expect(readFileSync(calls, "utf8")).toBe("call\n");
      expect(readRepos().repos[0]).toMatchObject({ name: "Acme v1", error: expect.any(String) });

      git(clone, "config", "remote.origin.uploadpack", uploadPack);
      await refreshAllRepos();

      expect(countFetches()).toBe(1);
      expect(readRepos().repos[0]).toMatchObject({ name: "Acme v2", error: null });
    });

    test("a branch deleted upstream is reported without a fetch", async () => {
      git(origin, "symbolic-ref", "HEAD", "refs/heads/develop");
      git(origin, "branch", "-D", "main");
      await refreshAllRepos();

      expect(countFetches()).toBe(0);
      expect(readRepos().repos[0]).toMatchObject({ error: expect.stringContaining('"main"') });
    });

    test("a beta repo without a develop branch is not fetched on every refresh", async () => {
      git(origin, "branch", "-D", "develop");
      writeRepos({ repos: [repoEntry({ beta: true })] });
      await refreshAllRepos();

      expect(countFetches()).toBe(0);
      expect(readRepos().repos[0].error).toBeNull();
    });
  });

  test("refreshing one repo leaves the others untouched", async () => {
    const otherClone = join(clone, "..", "acme-other");
    git(root, "clone", "-q", "--depth", "1", `file://${origin}`, otherClone);
    const other = repoEntry({ url: "https://example.com/acme/other.git", localPath: "acme-other" });
    writeRepos({ repos: [repoEntry(), other] });
    const otherHead = git(otherClone, "rev-parse", "HEAD");
    pushNewVersion("Acme v2");
    await refreshRepo(REPO_URL);

    expect(readRepos().repos[0].name).toBe("Acme v2");
    expect(readRepos().repos[1]).toEqual(other);
    expect(git(otherClone, "rev-parse", "origin/main")).toBe(otherHead);
  });
});

describe("repo status", () => {
  test("a shallow clone reports at most one behind, and zero once refreshed", async () => {
    pushNewVersion("Acme v2");
    pushNewVersion("Acme v3");
    expect(await getReposStatus()).toEqual([{ url: REPO_URL, behind: 1 }]);

    await refreshRepo(REPO_URL);
    expect(await getReposStatus()).toEqual([{ url: REPO_URL, behind: 0 }]);
  });

  test("a repo whose fetch fails reports zero behind", async () => {
    git(clone, "remote", "set-url", "origin", join(root, "does-not-exist.git"));
    expect(await getReposStatus()).toEqual([{ url: REPO_URL, behind: 0 }]);
  });

  test("a repo refreshed while its check is in flight is not called behind", async () => {
    const asked = join(root, "asked");
    const go = join(root, "go");
    const uploadPack = join(root, "slow-upload-pack.sh");
    writeFileSync(
      uploadPack,
      `#!/bin/sh\nif mkdir "${asked}.first" 2>/dev/null; then\n  git-upload-pack "$@"\n  touch "${asked}"\n  while [ ! -e "${go}" ]; do sleep 0.05; done\nelse\n  exec git-upload-pack "$@"\nfi\n`,
      { mode: 0o755 },
    );
    git(clone, "config", "remote.origin.uploadpack", uploadPack);
    const status = getReposStatus();
    while (!existsSync(asked)) await Bun.sleep(10);
    pushNewVersion("Acme v2");
    await refreshRepo(REPO_URL);
    writeFileSync(go, "");
    expect(await status).toEqual([{ url: REPO_URL, behind: 0 }]);
    expect(readRepos().repos[0].name).toBe("Acme v2");
  });

  test("a repo that never answers does not hold up other store work", async () => {
    const asked = Promise.withResolvers<void>();
    const silent = Bun.listen({
      hostname: "127.0.0.1",
      port: 0,
      socket: { open: () => asked.resolve(), data() {} },
    });
    git(clone, "remote", "set-url", "origin", `http://127.0.0.1:${silent.port}/ext.git`);
    const status = getReposStatus().then(() => "status");
    try {
      await asked.promise;
      const other = runStoreExclusive(async () => "other work");
      expect(await Promise.race([status, other])).toBe("other work");
    } finally {
      silent.stop(true);
      await status;
    }
  });
});

describe("adding a repo", () => {
  test("a non git url is refused", async () => {
    await expect(addRepo("ftp://example.com/x")).rejects.toThrow("Invalid git URL.");
    await expect(addRepo("   ")).rejects.toThrow("Invalid git URL.");
  });

  test("a repo that is already added is refused, with or without .git", async () => {
    await expect(addRepo("https://example.com/acme/ext")).rejects.toThrow(
      "This repository is already added.",
    );
  });

  test("a clone that fails surfaces git's error and writes nothing", async () => {
    await expect(addRepo("https://127.0.0.1:1/acme/other.git")).rejects.toThrow();
    expect(readRepos().repos).toHaveLength(1);
  });
});

describe("removing a repo", () => {
  test("deletes the clone and the entry", async () => {
    await removeRepo("https://example.com/acme/ext");
    expect(readRepos().repos).toEqual([]);
    expect(existsSync(clone)).toBe(false);
  });

  test("refuses the official repo", async () => {
    writeRepos({ repos: [repoEntry({ url: OFFICIAL_URL, localPath: "official" })] });
    await expect(removeRepo(OFFICIAL_URL)).rejects.toThrow(
      "The official extensions repository cannot be removed.",
    );
  });

  test("refuses while items from it are installed", async () => {
    writeRepos({
      repos: [repoEntry()],
      installed: [
        {
          repoUrl: REPO_URL,
          type: ExtensionStoreType.Plugin,
          itemPath: "plugins/a",
          installedAs: "a",
          installedAt: "x",
          version: "1",
        },
      ],
    });
    await expect(removeRepo(REPO_URL)).rejects.toThrow("Delete these items first: plugin a");
  });

  test("an unknown url is refused", async () => {
    await expect(removeRepo("https://example.com/nope/nope.git")).rejects.toThrow(
      "Repository not found.",
    );
  });
});

describe("listing repos", () => {
  test("the official repo sorts first and the rest keep their order", async () => {
    writeRepos({
      repos: [
        repoEntry({ url: "https://example.com/a/one.git", localPath: "one" }),
        repoEntry({ url: OFFICIAL_URL, localPath: "official" }),
        repoEntry({ url: "https://example.com/a/two.git", localPath: "two" }),
      ],
    });
    expect((await getRepos()).map((r) => r.url)).toEqual([
      OFFICIAL_URL,
      "https://example.com/a/one.git",
      "https://example.com/a/two.git",
    ]);
  });

  test("the old official repo is migrated: installed items repointed, old clone removed", async () => {
    const oldUrl = "https://github.com/fccview/fccview-degoog-extensions.git";
    mkdirSync(join(process.env.DEGOOG_DATA_DIR!, "store", "old-official"));
    writeRepos({
      repos: [
        repoEntry({ url: OFFICIAL_URL, localPath: "official" }),
        repoEntry({ url: oldUrl, localPath: "old-official" }),
      ],
      installed: [
        {
          repoUrl: oldUrl,
          type: ExtensionStoreType.Theme,
          itemPath: "themes/t",
          installedAs: "t",
          installedAt: "x",
          version: "1",
        },
      ],
    });
    expect((await getRepos()).map((r) => r.url)).toEqual([OFFICIAL_URL]);
    expect((readRepos().installed[0] as { repoUrl: string }).repoUrl).toBe(OFFICIAL_URL);
    expect(existsSync(join(process.env.DEGOOG_DATA_DIR!, "store", "old-official"))).toBe(false);
  });
});
