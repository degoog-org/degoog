import { RepoAvatar } from "./repo-avatar";
import { repoKey } from "../model";
import type { RepoInfo } from "../../../types/store-tab";

const STACK_LIMIT = 3;

export const RepoStack = ({ repos }: { repos: RepoInfo[] }): JSX.Element => (
  <span class="store-repo-stack" aria-hidden="true">
    {repos.slice(0, STACK_LIMIT).map((repo) => (
      <RepoAvatar key={repoKey(repo.url)} repo={repo} />
    ))}
  </span>
);
