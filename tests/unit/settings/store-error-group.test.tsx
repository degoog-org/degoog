import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import { renderHtml } from "../../../src/shared/ui/tribute/html";
import { installClientEnv } from "../../helpers/client-env";
import type { RepoInfo, StoreActions, StoreState } from "../../../src/client/types/store-tab";

type PanelModule = typeof import("../../../src/client/settings/store/render/attention/attention-panel");

let AttentionPanel: PanelModule["AttentionPanel"];
let restoreClientEnv: () => void;

const _repo = (name: string, error: string | null): RepoInfo => ({
  url: `https://example.test/${name}.git`,
  localPath: name,
  addedAt: "",
  lastFetched: "",
  name,
  description: "",
  error,
});

const _render = (repos: RepoInfo[]): string =>
  renderHtml(
    <AttentionPanel
      state={{ repos, behind: {}, restartReasons: [], repoBusy: new Set() } as unknown as StoreState}
      actions={{} as StoreActions}
    />,
  );

const _count = (html: string, part: string): number => html.split(part).length - 1;

beforeAll(async () => {
  restoreClientEnv = installClientEnv();
  ({ AttentionPanel } = await import(
    "../../../src/client/settings/store/render/attention/attention-panel"
  ));
});

afterAll(() => restoreClientEnv());

describe("repos that did not refresh", () => {
  test("share one row with at most three pictures", () => {
    const html = _render(["a", "b", "c", "d"].map((name) => _repo(name, `${name} broke`)));

    expect(_count(html, "store-att-row")).toBe(1);
    expect(_count(html, "store-repo-img store-avatar")).toBe(3);
    expect(html).not.toContain("broke");
  });

  test("a single one still says what went wrong", () => {
    const html = _render([_repo("a", "a broke"), _repo("b", null)]);

    expect(_count(html, "store-repo-img store-avatar")).toBe(1);
    expect(html).toContain("a broke");
  });
});
