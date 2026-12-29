import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import type { StoreContext } from "../../../src/client/types/store-tab";

const REPO_URL = "https://example.com/acme/ext.git";
const OTHER_URL = "https://example.com/acme/other.git";

const STATUS_PATH = "/api/store/repos/status";

const saved = {
  window: globalThis.window,
  fetch: globalThis.fetch,
  EventSource: globalThis.EventSource,
};
let calls: { url: string; body: unknown }[] = [];
let ok = true;
let streamEnd: "done" | "failed" = "failed";
let statusReply: () => Promise<Response>;

const statuses = (repo: number, other: number): Response =>
  Response.json({
    statuses: [
      { url: REPO_URL, behind: repo },
      { url: OTHER_URL, behind: other },
    ],
  });

class FakeEventSource {
  addEventListener(type: string, listener: (e: { data: string }) => void): void {
    if (type === streamEnd) queueMicrotask(() => listener({ data: '{"failed":0}' }));
  }
  close(): void {}
}

mock.module("../../../src/client/settings/shared/flash-msg", () => ({
  flashError: () => {},
  flashSuccess: () => {},
}));

beforeAll(() => {
  Object.assign(globalThis, {
    window: {
      scopedT: () => (key: string) => key,
      location: { hash: "" },
      __DEGOOG_BASE_URL__: "",
    },
    EventSource: FakeEventSource,
    fetch: async (url: string, init?: RequestInit) => {
      if (url === STATUS_PATH) return statusReply();
      calls.push({ url, body: JSON.parse(String(init?.body ?? "null")) });
      return Response.json(ok ? { ok } : { error: "nope" }, { status: ok ? 200 : 400 });
    },
  });
});

afterAll(() => {
  Object.assign(globalThis, saved);
  mock.restore();
});

beforeEach(() => {
  calls = [];
  ok = true;
  streamEnd = "failed";
  statusReply = async () => statuses(0, 0);
});

const setup = async () => {
  const { createStoreState } = await import("../../../src/client/settings/store/state");
  const { repoKey } = await import("../../../src/client/settings/store/model");
  const { loadBehind } = await import("../../../src/client/settings/store/behind");
  const actions = await import("../../../src/client/settings/store/actions/repo-actions");
  const state = createStoreState();
  state.repos = [REPO_URL, OTHER_URL].map((url) => ({
    url,
    localPath: url,
    addedAt: "",
    lastFetched: "",
    name: url,
    description: "",
    error: null,
  }));
  state.behind = { [repoKey(REPO_URL)]: 1, [repoKey(OTHER_URL)]: 1 };
  const ctx: StoreContext = {
    state,
    getToken: () => null,
    render: () => {},
    reload: async () => {},
    focus: () => {},
    scrollToViews: () => {},
    showRestartNotice: () => {},
  };
  return { ctx, state, repoKey, loadBehind, ...actions };
};

describe("refreshing one repo from the store tab", () => {
  test("sends a single request for that repo and clears only its behind count", async () => {
    const { ctx, state, repoKey, refreshRepo } = await setup();
    await refreshRepo(ctx, REPO_URL);

    expect(calls).toEqual([{ url: "/api/store/repos/refresh", body: { url: REPO_URL } }]);
    expect(state.behind).toEqual({ [repoKey(OTHER_URL)]: 1 });
  });

  test("a failed refresh refetches the behind counts", async () => {
    ok = false;
    const { ctx, state, repoKey, refreshRepo } = await setup();
    await refreshRepo(ctx, REPO_URL);
    await Bun.sleep(0);

    expect(state.behind[repoKey(REPO_URL)]).toBe(0);
    expect(state.repoNotes.get(repoKey(REPO_URL))?.ok).toBe(false);
  });
});

describe("opening the store tab", () => {
  test("refreshes every repo and skips the behind check when all of them succeeded", async () => {
    const { ctx, state, refreshOnOpen } = await setup();
    let asked = 0;
    statusReply = async () => {
      asked++;
      return statuses(1, 1);
    };
    await refreshOnOpen(ctx);

    expect(calls).toEqual([{ url: "/api/store/repos/refresh", body: {} }]);
    expect(asked).toBe(0);
    expect(state.behind).toEqual({});
  });

  test("still asks who is behind when the request failed", async () => {
    ok = false;
    const { ctx, state, repoKey, refreshOnOpen } = await setup();
    statusReply = async () => statuses(1, 0);
    await refreshOnOpen(ctx);

    expect(state.behind).toEqual({ [repoKey(REPO_URL)]: 1, [repoKey(OTHER_URL)]: 0 });
  });
});

describe("retrying from the bundled error", () => {
  test("refreshes every failed repo and leaves the healthy ones alone", async () => {
    const { ctx, state, retryFailedRepos } = await setup();
    const third = { ...state.repos[0], url: "https://example.com/acme/third.git" };
    state.repos = [...state.repos.map((repo) => ({ ...repo, error: "nope" })), third];
    await retryFailedRepos(ctx);

    expect(calls.map((call) => call.body)).toEqual([{ url: REPO_URL }, { url: OTHER_URL }]);
  });

  test("retry can be pressed again when the store failed to reload", async () => {
    const { ctx, state, retryFailedRepos } = await setup();
    state.repos = state.repos.map((repo) => ({ ...repo, error: "nope" }));
    ctx.reload = () => Promise.reject(new Error("offline"));
    await retryFailedRepos(ctx);

    expect(calls.length).toBe(2);
    expect(state.repoBusy.size).toBe(0);
  });

  test("a slow reload cannot bring back an error the next one cleared", async () => {
    const { ctx, state, retryFailedRepos } = await setup();
    state.repos = state.repos.map((repo) => ({ ...repo, error: "nope" }));
    let reloads = 0;
    ctx.reload = async () => {
      const fixed = [REPO_URL, OTHER_URL].slice(0, ++reloads);
      await Bun.sleep(fixed.length === 1 ? 10 : 0);
      state.repos = state.repos.map((repo) => ({
        ...repo,
        error: fixed.includes(repo.url) ? null : "nope",
      }));
    };
    await retryFailedRepos(ctx);

    expect(state.repos.map((repo) => repo.error)).toEqual([null, null]);
  });
});

describe("behind counts and status responses", () => {
  test("a late status response cannot restore a count the refresh cleared", async () => {
    const { ctx, state, repoKey, refreshRepo, loadBehind } = await setup();
    const reply = Promise.withResolvers<Response>();
    statusReply = () => reply.promise;
    const pending = loadBehind(ctx);
    await refreshRepo(ctx, REPO_URL);
    reply.resolve(statuses(1, 3));
    await pending;

    expect(state.behind).toEqual({ [repoKey(OTHER_URL)]: 3 });
  });

  test("a finished bulk refresh discards a pending status response", async () => {
    const { ctx, state, refreshAllRepos, loadBehind } = await setup();
    const reply = Promise.withResolvers<Response>();
    statusReply = () => reply.promise;
    const pending = loadBehind(ctx);
    streamEnd = "done";
    await refreshAllRepos(ctx);
    reply.resolve(statuses(1, 1));
    await pending;

    expect(state.behind).toEqual({});
  });

  test("a bulk refresh without a summary refetches the counts", async () => {
    const { ctx, state, repoKey, refreshAllRepos } = await setup();
    statusReply = async () => statuses(0, 1);
    await refreshAllRepos(ctx);
    await Bun.sleep(0);

    expect(state.behind).toEqual({ [repoKey(REPO_URL)]: 0, [repoKey(OTHER_URL)]: 1 });
  });

  test("a failed refetch keeps the existing counts", async () => {
    const { ctx, state, repoKey, refreshAllRepos } = await setup();
    statusReply = () => Promise.reject(new Error("offline"));
    await refreshAllRepos(ctx);
    await Bun.sleep(0);

    expect(state.behind).toEqual({ [repoKey(REPO_URL)]: 1, [repoKey(OTHER_URL)]: 1 });
  });

  test("a rejected beta switch refetches the counts and keeps its error", async () => {
    ok = false;
    const { ctx, state, repoKey, setRepoBeta } = await setup();
    statusReply = async () => statuses(0, 1);
    await setRepoBeta(ctx, REPO_URL, true);
    await Bun.sleep(0);

    expect(state.behind[repoKey(REPO_URL)]).toBe(0);
    expect(state.repoNotes.get(repoKey(REPO_URL))).toEqual({ ok: false, text: "nope" });
  });
});
