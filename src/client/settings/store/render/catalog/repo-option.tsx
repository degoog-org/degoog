import { Checkbox } from "../../../../../shared/ui/components/primitives/checkbox";
import { RepoAvatar } from "../repo-avatar";
import type { RepoInfo } from "../../../../types/store-tab";

export const RepoOption = ({
  repo,
  count,
  checked,
  onToggle,
}: {
  repo: RepoInfo;
  count: number;
  checked: boolean;
  onToggle: (on: boolean) => void;
}): JSX.Element => (
  <label class="degoog-checkbox-wrap store-repo-opt">
    <Checkbox
      variant="row"
      checked={checked}
      onChange={(event) => onToggle((event.currentTarget as HTMLInputElement).checked)}
    />
    <RepoAvatar repo={repo} />
    <span class="store-repo-opt-name">{repo.name}</span>
    <span class="store-repo-opt-n">{count.toLocaleString()}</span>
  </label>
);
