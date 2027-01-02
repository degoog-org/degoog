import { VersionChange } from "../version-change";
import { hasUpdate } from "../../model";
import { st } from "../../format";
import type { StoreItem } from "../../../../types/store-tab";

const _version = (item: StoreItem): JSX.Element | null => {
  if (hasUpdate(item))
    return <VersionChange from={item.installedVersion ?? "?"} to={item.version} />;
  const version = item.installed ? item.installedVersion : item.version;
  return version ? <span class="store-card-version">{`v${version}`}</span> : null;
};

export const CardSource = ({ item }: { item: StoreItem }): JSX.Element => {
  const repo = item.untracked ? st("not-in-repo") : item.repoName;
  return (
    <div class="store-card-source">
      {_version(item)}
      {repo ? (
        <span class="store-card-repo" title={repo}>
          {repo}
        </span>
      ) : null}
    </div>
  );
};
