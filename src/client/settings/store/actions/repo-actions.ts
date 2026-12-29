import { confirmModal } from "../../../modules/modals/confirm-modal/confirm";
import { flashError, flashSuccess } from "../../shared/flash-msg";
import { sendStore, streamStoreOp } from "../api";
import { loadBehind, settleAllBehind, settleBehind } from "../behind";
import { findRepo, hasUpdate, repoBehind, repoItems, repoKey } from "../model";
import { ADD_INPUT_ID } from "../render/repos/repo-add-form";
import { counted, st } from "../format";
import type { RepoInfo, StoreContext } from "../../../types/store-tab";

const GIT_PROTOCOLS = new Set(["http:", "https:", "ssh:"]);

const _isGitUrl = (url: string): boolean => {
  try {
    return GIT_PROTOCOLS.has(new URL(url.replace(/\.git$/, "")).protocol);
  } catch {
    return false;
  }
};

const _updateCount = (ctx: StoreContext, repo: RepoInfo): number =>
  repoItems(ctx.state, repo).filter(hasUpdate).length;

export const refreshRepo = async (
  ctx: StoreContext,
  url: string,
  quiet = false,
): Promise<void> => {
  const { state } = ctx;
  const repo = findRepo(state, url);
  if (!repo) return;
  const key = repoKey(url);
  const before = _updateCount(ctx, repo);
  state.repoBusy.add(key);
  state.repoNotes.delete(key);
  ctx.render();
  const res = await sendStore("/api/store/repos/refresh", { url: repo.url }, ctx.getToken);
  try {
    await ctx.reload();
  } catch (err) {
    console.debug("[store] reload after refresh failed", err);
  } finally {
    state.repoBusy.delete(key);
  }
  const after = findRepo(state, url);
  if (!res.ok || !after || after.error) {
    state.repoNotes.set(key, { ok: false, text: st("still-failing") });
    if (!quiet) flashError(st("did-not-refresh-flash", { name: repo.name }));
    if (!after?.error) void loadBehind(ctx);
  } else {
    settleBehind(state, key);
    const fresh = _updateCount(ctx, after) - before;
    state.repoNotes.set(key, {
      ok: true,
      text: fresh > 0 ? counted("up-to-date-updates", fresh) : st("up-to-date"),
    });
    if (!quiet) flashSuccess(st("up-to-date-flash", { name: repo.name }));
  }
  ctx.render();
};

export const retryFailedRepos = async (ctx: StoreContext): Promise<void> => {
  const urls = ctx.state.repos.filter((repo) => repo.error).map((repo) => repo.url);
  if (urls.length === 1) return refreshRepo(ctx, urls[0]);
  for (const url of urls) await refreshRepo(ctx, url, true);
  const left = urls.filter((url) => findRepo(ctx.state, url)?.error).length;
  if (left) flashError(counted("repos-failed-flash", left));
  else flashSuccess(st("all-refreshed"));
};

export const setRepoBeta = async (
  ctx: StoreContext,
  url: string,
  beta: boolean,
): Promise<void> => {
  const { state } = ctx;
  const repo = findRepo(state, url);
  if (!repo || state.globalBeta) return;
  const key = repoKey(url);
  const previous = !!repo.beta;
  state.repoBusy.add(key);
  state.repoNotes.delete(key);
  repo.beta = beta;
  ctx.render();
  const res = await sendStore("/api/store/repos/beta", { url: repo.url, beta }, ctx.getToken);
  repo.beta = res.ok ? beta : previous;
  if (res.ok) settleBehind(state, key);
  else void loadBehind(ctx);
  state.repoNotes.set(
    key,
    res.ok
      ? { ok: true, text: st(beta ? "beta-on-note" : "beta-off-note") }
      : { ok: false, text: res.error || st("beta-failed") },
  );
  try {
    await ctx.reload();
  } catch (err) {
    console.debug("[store] reload after branch switch failed", err);
  } finally {
    state.repoBusy.delete(key);
    ctx.render();
  }
};

export const refreshBehind = (ctx: StoreContext): void => {
  ctx.state.repos
    .filter((r) => repoBehind(ctx.state, r) > 0)
    .forEach((r) => void refreshRepo(ctx, r.url));
};

export const refreshAllRepos = async (ctx: StoreContext): Promise<void> => {
  const { state } = ctx;
  state.refreshingAll = true;
  state.repoNotes.clear();
  ctx.render();
  const result = await streamStoreOp("/api/store/repos/refresh/stream", "repo", (e) => {
    if (!e.url) return;
    if (e.phase === "start") state.repoBusy.add(repoKey(e.url));
    else state.repoBusy.delete(repoKey(e.url));
    ctx.render();
  });
  await ctx.reload();
  if (result) settleAllBehind(state);
  else void loadBehind(ctx);
  state.repoBusy.clear();
  state.refreshingAll = false;
  ctx.render();
  const failed = result ? state.repos.filter((r) => r.error).length : state.repos.length;
  if (failed) flashError(counted("repos-failed-flash", failed));
  else flashSuccess(st("all-refreshed"));
};

export const refreshOnOpen = async (ctx: StoreContext): Promise<void> => {
  const { state } = ctx;
  const res = await sendStore("/api/store/repos/refresh", {}, ctx.getToken);
  await ctx.reload();
  if (res.ok) settleAllBehind(state);
  ctx.render();
  if (!res.ok) await loadBehind(ctx);
};

export const removeRepo = async (ctx: StoreContext, url: string): Promise<void> => {
  const { state } = ctx;
  const repo = findRepo(state, url);
  if (!repo) return;
  const ok = await confirmModal({
    title: st("remove-repo-title", { name: repo.name }),
    message: st("remove-repo-message"),
    confirmLabel: st("remove"),
    danger: true,
  });
  if (!ok) return;
  const key = repoKey(url);
  const installed = repoItems(state, repo).filter((i) => i.installed).length;
  if (installed) {
    state.repoNotes.set(key, {
      ok: false,
      text: counted("cant-remove", installed),
      showInstalled: true,
    });
    ctx.render();
    return;
  }
  const res = await sendStore("/api/store/repos", { url: repo.url }, ctx.getToken, "DELETE");
  if (!res.ok) {
    state.repoNotes.set(key, { ok: false, text: res.error || st("failed-remove-repo") });
    ctx.render();
    return;
  }
  state.repoSel = state.repoSel.filter((u) => u !== key);
  if (state.expanded === key) state.expanded = "";
  settleBehind(state, key);
  await ctx.reload();
  ctx.render();
  flashSuccess(st("removed-flash", { name: repo.name }));
};

export const addRepo = async (ctx: StoreContext): Promise<void> => {
  const { state } = ctx;
  const url = state.addDraft.trim();
  state.addError = "";
  if (!url) {
    ctx.render();
    ctx.focus(`#${ADD_INPUT_ID}`);
    return;
  }
  if (!_isGitUrl(url)) state.addError = st("add-invalid");
  else if (findRepo(state, url)) state.addError = st("add-duplicate");
  if (state.addError) {
    ctx.render();
    ctx.focus(`#${ADD_INPUT_ID}`);
    return;
  }
  state.adding = true;
  ctx.render();
  const res = await sendStore<RepoInfo>("/api/store/repos", { url }, ctx.getToken);
  if (res.ok) await ctx.reload();
  state.adding = false;
  const added = res.ok && res.data ? findRepo(state, res.data.url) : undefined;
  if (!added) {
    state.addError = res.error || st("failed-add-repo");
    ctx.render();
    ctx.focus(`#${ADD_INPUT_ID}`);
    return;
  }
  const key = repoKey(added.url);
  state.addDraft = "";
  state.expanded = key;
  state.repoNotes.set(key, {
    ok: true,
    text: counted("added-note", repoItems(state, added).length),
  });
  ctx.render();
  flashSuccess(st("added-flash", { name: added.name }));
};
