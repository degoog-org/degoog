import { afterAll, beforeAll, beforeEach, describe, expect, mock, test } from "bun:test";
import type { StoreContext } from "../../../src/client/types/store-tab";

const REPO_URL = "https://example.com/acme/ext.git";
const OTHER_URL = "https://example.com/acme/other.git";

const saved = { window: globalThis.window, fetch: globalThis.fetch };
let calls: { url: string; body: unknown }[] = [];
let ok = true;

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
    fetch: async (url: string, init?: RequestInit) => {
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
});

const setup = async () => {
  const { createStoreState } = await import("../../../src/client/settings/store/state");
  const { repoKey } = await import("../../../src/client/settings/store/model");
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
  return { ctx, state, repoKey, ...actions };
};

describe("refreshing one repo from the store tab", () => {
  test("sends a single request for that repo and clears only its behind count", async () => {
    const { ctx, state, repoKey, refreshRepo } = await setup();
    await refreshRepo(ctx, REPO_URL);

    expect(calls).toEqual([{ url: "/api/store/repos/refresh", body: { url: REPO_URL } }]);
    expect(state.behind).toEqual({ [repoKey(OTHER_URL)]: 1 });
  });

  test("a failed refresh keeps the behind count", async () => {
    ok = false;
    const { ctx, state, repoKey, refreshRepo } = await setup();
    await refreshRepo(ctx, REPO_URL);

    expect(state.behind[repoKey(REPO_URL)]).toBe(1);
  });
});
