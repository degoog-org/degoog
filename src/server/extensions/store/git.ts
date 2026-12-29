import type { Subprocess } from "bun";
import { rm, realpath, stat, writeFile } from "fs/promises";
import { join, relative, isAbsolute } from "path";
import { logger } from "../../utils/logger";
import { maskProxy, pickBatter } from "../../utils/net/outgoing";
import { withRemoteDns } from "../../utils/net/proxy-url";
import { getStoreDir } from "./persistence";
import { storeProxied } from "./store-proxy";

const CLONE_TIMEOUT_MS = 60_000;
const FETCH_TIMEOUT_MS = 15_000;
const GC_TIMEOUT_MS = 60_000;
const LOCAL_TIMEOUT_MS = 15_000;
const WORKTREE_TIMEOUT_MS = 60_000;
const KILL_GRACE_MS = 5_000;
const PRUNE_RETRY_BACKOFF_MS = 60 * 60_000;
const BETA_BRANCH = "develop";
const FALLBACK_DEFAULT_BRANCHES = ["main", "master"];
const LS_REMOTE = ["-c", "protocol.version=0", "ls-remote"];
const SAFE_BRANCH_NAME = /^[A-Za-z0-9._/-]+$/;
const STALE_LOCK_FILES = ["shallow.lock", "index.lock"];
const PRUNE_MARKER = "degoog-prune-pending";
const URL_USERINFO = /\b([a-z][a-z0-9+.-]*:\/\/)[^\s/]+@/gi;
const SSH_REMOTE = /^(ssh|git\+ssh|ssh\+git):\/\/|^[^\s/:@]+@[^\s/:]+:/i;
const SSH_BEHIND_STORE_PROXY =
  'This repository uses an ssh URL, which can\'t go through the store proxy. Add it with its https URL instead, or turn off "Use proxies for the store" in Settings > Server > Proxies.';

export const isGlobalBetaStore = (): boolean => process.env.DEGOOG_BETA_STORE === "1";

const wantsBeta = (beta: boolean): boolean => isGlobalBetaStore() || beta;

interface GitRun {
  exit: number;
  stdout: string;
  stderr: string;
  timedOut: boolean;
}

const killProcessGroup = (proc: Subprocess, signal: NodeJS.Signals): void => {
  try {
    process.kill(-proc.pid, signal);
  } catch (err) {
    logger.debug("store:repo", `could not signal git process group ${proc.pid}`, err);
    proc.kill(signal);
  }
};

type GitEnv = Record<string, string | undefined>;

const _proxyUserinfo = (env?: GitEnv): string[] => {
  const found: string[] = [];
  const count = Number(env?.GIT_CONFIG_COUNT ?? 0);
  for (let i = 0; i < count; i++) {
    if (!/proxy$/i.test(env?.[`GIT_CONFIG_KEY_${i}`] ?? "")) continue;
    const value = env?.[`GIT_CONFIG_VALUE_${i}`] ?? "";
    const start = value.indexOf("://") + 3;
    const at = value.lastIndexOf("@");
    if (start >= 3 && at > start) found.push(value.slice(start, at));
  }
  return found;
};

const _hideProxyUserinfo = (text: string, env?: GitEnv): string =>
  _proxyUserinfo(env).reduce((out, userinfo) => out.replaceAll(`://${userinfo}@`, "://***@"), text);

const runGit = async (
  args: string[],
  opts: { cwd?: string; timeoutMs?: number; env?: GitEnv } = {},
): Promise<GitRun> => {
  const proc = Bun.spawn(["git", ...args], {
    cwd: opts.cwd,
    env: opts.env,
    stdout: "pipe",
    stderr: "pipe",
    detached: true,
  });
  let timedOut = false;
  let killTimer: ReturnType<typeof setTimeout> | undefined;
  const timer =
    opts.timeoutMs === undefined
      ? undefined
      : setTimeout(() => {
          timedOut = true;
          killProcessGroup(proc, "SIGTERM");
          killTimer = setTimeout(() => killProcessGroup(proc, "SIGKILL"), KILL_GRACE_MS);
        }, opts.timeoutMs);
  try {
    const [exit, stdout, stderr] = await Promise.all([
      proc.exited,
      new Response(proc.stdout).text(),
      new Response(proc.stderr).text(),
    ]);
    return { exit, stdout, stderr: _hideProxyUserinfo(stderr, opts.env), timedOut };
  } finally {
    clearTimeout(timer);
    clearTimeout(killTimer);
  }
};

const _httpHost = (url: string): string | null => {
  try {
    const parsed = new URL(url);
    return parsed.protocol === "http:" || parsed.protocol === "https:" ? parsed.hostname : null;
  } catch {
    return null;
  }
};

const _withGitConfig = (entries: Record<string, string>): GitEnv => {
  const env: GitEnv = { ...process.env };
  let index = Number(env.GIT_CONFIG_COUNT) || 0;
  for (const [key, value] of Object.entries(entries)) {
    env[`GIT_CONFIG_KEY_${index}`] = key;
    env[`GIT_CONFIG_VALUE_${index}`] = value;
    index++;
  }
  env.GIT_CONFIG_COUNT = String(index);
  return env;
};

const _proxyEnv = async (url: string): Promise<GitEnv | undefined> => {
  if (!(await storeProxied())) return undefined;
  if (SSH_REMOTE.test(url)) throw new Error(SSH_BEHIND_STORE_PROXY);
  const host = _httpHost(url);
  if (!host) return undefined;
  const proxy = await pickBatter(undefined, host);
  if (!proxy) return undefined;
  logger.debug("store:repo", `git via proxy=${maskProxy(proxy.url)} host=${host}`);
  const proxyUrl = withRemoteDns(proxy.url);
  const env = _withGitConfig({
    "http.proxy": proxyUrl,
    [`http.${url}.proxy`]: proxyUrl,
    "remote.origin.proxy": proxyUrl,
  });
  delete env.NO_PROXY;
  delete env.no_proxy;
  return env;
};

const _originProxyEnv = async (repoPath: string): Promise<GitEnv | undefined> => {
  if (!(await storeProxied())) return undefined;
  const origin = await runGit(["-C", repoPath, "remote", "get-url", "origin"], {
    timeoutMs: LOCAL_TIMEOUT_MS,
  });
  return origin.exit === 0 ? _proxyEnv(origin.stdout.trim()) : undefined;
};

const sanitizeGitError = (raw: string): string => {
  if (!raw) return raw;
  return raw
    .replace(URL_USERINFO, "$1***@")
    .replaceAll(getStoreDir(), "<store>")
    .replaceAll(process.cwd(), "<workdir>")
    .replace(/'\/[^'\n]*'/g, "'<path>'")
    .replace(/\/[A-Za-z0-9_./-]+\/(?=\.git\b)/g, "<path>/")
    .trim();
};

const isLockError = (stderr: string): boolean =>
  /shallow\.lock|shallow file has changed|index\.lock|another git process/i.test(stderr);

const isInsideStore = async (repoPath: string): Promise<boolean> => {
  try {
    const root = await realpath(getStoreDir());
    const target = await realpath(repoPath);
    const rel = relative(root, target);
    return rel !== "" && !rel.startsWith("..") && !isAbsolute(rel);
  } catch (err) {
    logger.warn("store:repo", `could not resolve repo path ${repoPath}`, err);
    return false;
  }
};

const cleanGitLocks = async (repoPath: string): Promise<void> => {
  if (!(await isInsideStore(repoPath))) {
    logger.warn("store:repo", `refusing to clean locks outside store dir: ${repoPath}`);
    return;
  }
  const gitDir = join(repoPath, ".git");
  await Promise.all(
    STALE_LOCK_FILES.map((name) =>
      rm(join(gitDir, name), { force: true }).catch((err) =>
        logger.debug("store:repo", `could not remove stale ${name} in ${repoPath}`, err),
      ),
    ),
  );
};

const headBranch = async (repoPath: string): Promise<string> =>
  (await runGit(["-C", repoPath, "rev-parse", "--abbrev-ref", "HEAD"], { timeoutMs: LOCAL_TIMEOUT_MS }))
    .stdout.trim();

export const isOnBetaBranch = async (repoPath: string): Promise<boolean> =>
  (await headBranch(repoPath)) === BETA_BRANCH;

const runFetchRef = async (repoPath: string, branch: string): Promise<GitRun> =>
  runGit(
    ["-C", repoPath, "fetch", "--depth", "1", "origin", `+${branch}:refs/remotes/origin/${branch}`],
    { timeoutMs: FETCH_TIMEOUT_MS, env: await _originProxyEnv(repoPath) },
  );

export const fetchRef = async (
  repoPath: string,
  branch: string,
): Promise<{ ok: boolean; notFound: boolean; error: string }> => {
  let run = await runFetchRef(repoPath, branch);
  if (run.exit !== 0 && !run.timedOut && isLockError(run.stderr)) {
    logger.warn("store:repo", `git lock detected during fetch, clearing stale locks and retrying`);
    await cleanGitLocks(repoPath);
    run = await runFetchRef(repoPath, branch);
  }
  if (run.exit === 0) return { ok: true, notFound: false, error: "" };
  const notFound = /couldn't find remote ref|remote ref does not exist|invalid refspec/i.test(
    run.stderr,
  );
  return {
    ok: false,
    notFound,
    error: run.timedOut ? "Fetch timed out" : sanitizeGitError(run.stderr),
  };
};

const switchBranch = async (
  repoPath: string,
  branch: string,
): Promise<{ ok: boolean; notFound: boolean }> => {
  const fetched = await fetchRef(repoPath, branch);
  if (!fetched.ok) return { ok: false, notFound: fetched.notFound };
  const run = await runGit(["-C", repoPath, "checkout", "-B", branch, `origin/${branch}`], {
    timeoutMs: WORKTREE_TIMEOUT_MS,
  });
  return { ok: run.exit === 0, notFound: false };
};

export const hardReset = async (
  repoPath: string,
  ref: string,
): Promise<{ ok: boolean; error: string }> => {
  const run = await runGit(["-C", repoPath, "reset", "--hard", ref], { timeoutMs: WORKTREE_TIMEOUT_MS });
  if (run.exit === 0) return { ok: true, error: "" };
  return { ok: false, error: run.timedOut ? "Reset timed out" : sanitizeGitError(run.stderr) };
};

const isSafeBranchName = (name: string): boolean =>
  SAFE_BRANCH_NAME.test(name) && !name.startsWith("-") && !name.includes("..");

const remoteDefaultBranch = async (repoPath: string): Promise<string | null> => {
  const run = await runGit(["-C", repoPath, ...LS_REMOTE, "--symref", "origin", "HEAD"], {
    timeoutMs: FETCH_TIMEOUT_MS,
    env: await _originProxyEnv(repoPath),
  });
  if (run.exit !== 0) {
    const reason = run.timedOut ? "timed out" : sanitizeGitError(run.stderr);
    logger.warn("store:branch", `could not resolve remote default branch: ${reason}`);
    return null;
  }
  const name = run.stdout.match(/^ref: refs\/heads\/(\S+)\tHEAD$/m)?.[1];
  return name && name !== BETA_BRANCH && isSafeBranchName(name) ? name : null;
};

const revertToDefaultBranch = async (repoPath: string): Promise<boolean> => {
  const resolved = await remoteDefaultBranch(repoPath);
  const candidates = resolved ? [resolved] : FALLBACK_DEFAULT_BRANCHES;
  for (const branch of candidates) {
    if ((await switchBranch(repoPath, branch)).ok) return true;
  }
  return false;
};

export const syncBranch = async (repoPath: string, beta = false): Promise<void> => {
  const current = await headBranch(repoPath);
  if (wantsBeta(beta)) {
    if (current === BETA_BRANCH) return;
    const result = (await lacksBetaBranch(repoPath))
      ? { ok: false, notFound: true }
      : await switchBranch(repoPath, BETA_BRANCH);
    if (!result.ok) {
      if (result.notFound) {
        logger.debug(
          "store:branch",
          `repo has no "${BETA_BRANCH}" branch, staying on "${current}" - normal for third-party repos`,
        );
      } else {
        logger.warn(
          "store:branch",
          `failed to switch repo to "${BETA_BRANCH}", staying on "${current}"`,
        );
      }
    }
    return;
  }
  if (current === BETA_BRANCH && !(await revertToDefaultBranch(repoPath))) {
    logger.warn("store:branch", `could not revert repo off ${BETA_BRANCH}`);
  }
};

export const lacksBetaBranch = async (repoPath: string): Promise<boolean> => {
  const run = await runGit(["-C", repoPath, ...LS_REMOTE, "--heads", "origin", BETA_BRANCH], {
    timeoutMs: FETCH_TIMEOUT_MS,
    env: await _originProxyEnv(repoPath),
  });
  return run.exit === 0 && !run.stdout.trim();
};

export const resolveTrackedBranch = (repoPath: string): Promise<string> => headBranch(repoPath);

const headSha = async (repoPath: string): Promise<string | null> => {
  const run = await runGit(["-C", repoPath, "rev-parse", "HEAD"], { timeoutMs: LOCAL_TIMEOUT_MS });
  if (run.exit === 0) return run.stdout.trim();
  const reason = run.timedOut ? "timed out" : sanitizeGitError(run.stderr);
  logger.warn("store:repo", `HEAD read failed: ${reason}`);
  return null;
};

const hasStaleCommits = async (repoPath: string): Promise<boolean> => {
  const head = await headSha(repoPath);
  if (!head) return false;
  const run = await runGit(["-C", repoPath, "reflog", "show", "--all", "--format=%H"], {
    timeoutMs: LOCAL_TIMEOUT_MS,
  });
  if (run.exit !== 0) {
    logger.warn("store:repo", `reflog read failed: ${sanitizeGitError(run.stderr)}`);
    return false;
  }
  return run.stdout.split("\n").some((sha) => sha.trim() && sha.trim() !== head);
};

const listStaleRefs = async (repoPath: string, tracked: string): Promise<string[]> => {
  const branch = await headBranch(repoPath);
  if (!branch || branch === "HEAD") return [];
  const keep = new Set([`refs/heads/${branch}`, `refs/remotes/origin/${tracked}`]);
  const run = await runGit(
    ["-C", repoPath, "for-each-ref", "--format=%(refname)", "refs/heads", "refs/remotes"],
    { timeoutMs: LOCAL_TIMEOUT_MS },
  );
  if (run.exit !== 0) {
    logger.warn("store:repo", `ref listing failed: ${sanitizeGitError(run.stderr)}`);
    return [];
  }
  return run.stdout.split("\n").map((ref) => ref.trim()).filter((ref) => ref && !keep.has(ref));
};

const dropRefs = async (repoPath: string, refs: string[]): Promise<void> => {
  for (const ref of refs) {
    const drop = await runGit(["-C", repoPath, "update-ref", "--no-deref", "-d", ref], {
      timeoutMs: LOCAL_TIMEOUT_MS,
    });
    if (drop.exit !== 0) {
      logger.warn("store:repo", `could not drop ${ref}: ${sanitizeGitError(drop.stderr)}`);
    }
  }
};

const pruneMarker = (repoPath: string): string => join(repoPath, ".git", PRUNE_MARKER);

const lastPruneAttempt = async (repoPath: string): Promise<number | null> =>
  stat(pruneMarker(repoPath)).then(
    (info) => info.mtimeMs,
    () => null,
  );

const tidyRepo = async (repoPath: string, tracked: string): Promise<void> => {
  const attemptedAt = await lastPruneAttempt(repoPath);
  if (attemptedAt !== null && Date.now() - attemptedAt < PRUNE_RETRY_BACKOFF_MS) {
    logger.debug("store:repo", `skipping prune of ${repoPath}, last attempt failed recently`);
    return;
  }
  const stale = await listStaleRefs(repoPath, tracked);
  if (attemptedAt === null && !stale.length && !(await hasStaleCommits(repoPath))) return;
  try {
    await writeFile(pruneMarker(repoPath), "");
  } catch (err) {
    logger.warn("store:repo", `could not mark ${repoPath} for pruning`, err);
    return;
  }
  await dropRefs(repoPath, stale);
  const expire = await runGit(["-C", repoPath, "reflog", "expire", "--expire=now", "--all"], {
    timeoutMs: LOCAL_TIMEOUT_MS,
  });
  if (expire.exit !== 0) {
    const reason = expire.timedOut ? "timed out" : sanitizeGitError(expire.stderr);
    logger.warn("store:repo", `reflog expire failed: ${reason}`);
    return;
  }
  const gc = await runGit(["-C", repoPath, "gc", "--prune=now", "--quiet"], {
    timeoutMs: GC_TIMEOUT_MS,
  });
  if (gc.exit !== 0) {
    const reason = gc.timedOut ? "timed out" : sanitizeGitError(gc.stderr);
    logger.warn("store:repo", `git gc failed: ${reason}`);
    return;
  }
  await rm(pruneMarker(repoPath), { force: true }).catch((err) =>
    logger.warn("store:repo", `could not clear prune marker for ${repoPath}`, err),
  );
};

export const marieKondo = async (repoPath: string, tracked: string): Promise<void> => {
  try {
    await tidyRepo(repoPath, tracked);
  } catch (err) {
    logger.warn("store:repo", `housekeeping failed for ${repoPath}`, err);
  }
};

type RemoteCheck = { sha: string; error: "" } | { sha: null; error: string };

const checkRemote = async (repoPath: string, branch: string): Promise<RemoteCheck> => {
  const ref = `refs/heads/${branch}`;
  const run = await runGit(["-C", repoPath, ...LS_REMOTE, "origin", ref], {
    timeoutMs: FETCH_TIMEOUT_MS,
    env: await _originProxyEnv(repoPath),
  });
  if (run.exit !== 0) {
    const reason = run.timedOut ? "Update check timed out" : sanitizeGitError(run.stderr);
    logger.warn("store:repo", `new commit check failed for ${branch}: ${reason}`);
    return { sha: null, error: reason || `Update check failed for ${branch}` };
  }
  const sha = run.stdout.split("\n").find((line) => line.endsWith(`\t${ref}`))?.split("\t")[0];
  return sha
    ? { sha, error: "" }
    : { sha: null, error: `The branch "${branch}" no longer exists in this repository.` };
};

const fetchedSha = async (repoPath: string, branch: string): Promise<string | null> => {
  const run = await runGit(
    ["-C", repoPath, "rev-parse", "--verify", "--quiet", `refs/remotes/origin/${branch}^{commit}`],
    { timeoutMs: LOCAL_TIMEOUT_MS },
  );
  return run.exit === 0 ? run.stdout.trim() : null;
};

export const fetchIfNew = async (
  repoPath: string,
  branch: string,
): Promise<{ ok: boolean; error: string }> => {
  const [remote, fetched] = await Promise.all([
    checkRemote(repoPath, branch),
    fetchedSha(repoPath, branch),
  ]);
  if (!remote.sha) return { ok: false, error: remote.error };
  if (remote.sha === fetched) return { ok: true, error: "" };
  return fetchRef(repoPath, branch);
};

export const hasNewCommit = async (repoPath: string, branch: string): Promise<boolean> => {
  const [head, { sha: remote }] = await Promise.all([
    headSha(repoPath),
    checkRemote(repoPath, branch),
  ]);
  if (!remote || !head || remote === head) return false;
  const hasRemote = await runGit(["-C", repoPath, "merge-base", "--is-ancestor", remote, "HEAD"], {
    timeoutMs: LOCAL_TIMEOUT_MS,
  });
  if (hasRemote.exit === 0 || (await headSha(repoPath)) !== head) return false;
  return (await headBranch(repoPath)) === branch;
};

export const cloneRepo = async (url: string, dest: string): Promise<void> => {
  const env = await _proxyEnv(url);
  const useBeta =
    isGlobalBetaStore() &&
    (
      await runGit([...LS_REMOTE, "--heads", url, BETA_BRANCH], { timeoutMs: FETCH_TIMEOUT_MS, env })
    ).stdout.trim().length > 0;
  const run = await runGit(
    ["clone", "--depth", "1", ...(useBeta ? ["--branch", BETA_BRANCH] : []), url, dest],
    { cwd: getStoreDir(), timeoutMs: CLONE_TIMEOUT_MS, env },
  );
  if (run.timedOut) throw new Error("Clone timed out");
  if (run.exit !== 0) {
    throw new Error(sanitizeGitError(run.stderr) || `Git clone failed with code ${run.exit}`);
  }
};
