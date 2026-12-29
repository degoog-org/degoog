import { Button } from "../../../../../shared/ui/components/primitives/button";
import { AttentionLabel } from "./attention-label";
import { AttentionRow } from "./attention-row";
import { BusyLabel } from "../busy-label";
import { RepoStack } from "../repo-stack";
import { repoKey } from "../../model";
import { ago, counted, listNames, st } from "../../format";
import type { RepoInfo, StoreActions, StoreState } from "../../../../types/store-tab";

const _OneError = ({ repo }: { repo: RepoInfo }): JSX.Element => (
  <>
    <code class="store-code">{repo.error ?? ""}</code>
    <br />
    {`${st("repo-failed-desc", { ago: ago(repo.lastFetched) })} `}
  </>
);

export const RepoErrorGroup = ({
  repos,
  state,
  actions,
}: {
  repos: RepoInfo[];
  state: StoreState;
  actions: StoreActions;
}): JSX.Element => {
  const busy = repos.some((repo) => state.repoBusy.has(repoKey(repo.url)));
  const only = repos.length === 1 ? repos[0] : null;
  return (
    <div class="settings-group">
      <AttentionRow
        label={
          <AttentionLabel
            icon="fa-circle-exclamation"
            danger
            text={
              only
                ? st("repo-failed", { name: only.name })
                : counted("repos-failed-flash", repos.length)
            }
          >
            <RepoStack repos={repos} />
          </AttentionLabel>
        }
        desc={
          <>
            {only ? (
              <_OneError repo={only} />
            ) : (
              `${st("repos-failed-desc", { names: listNames(repos.map((repo) => repo.name)) })} `
            )}
            <button
              type="button"
              class="settings-linkish"
              onClick={() => (only ? actions.manageRepo(only.url) : actions.setView("repos"))}
            >
              {st("manage")}
            </button>
          </>
        }
        control={
          <Button variant="secondary" disabled={busy} onClick={actions.retryFailed}>
            {busy ? <BusyLabel label={st("retrying")} /> : st("retry")}
          </Button>
        }
      />
    </div>
  );
};
