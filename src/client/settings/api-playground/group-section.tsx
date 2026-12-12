import type { ApiOperation } from "../../../shared/api-doc";
import { ServerSection } from "../server/render/server-section";
import { OperationCard } from "./operation-card";

export interface PlaygroundGroup {
  key: string;
  heading: string;
  desc: string;
  icon: string;
  operations: ApiOperation[];
}

export const groupDomId = (key: string): string => `api-group-${key}`;

export const GroupSection = ({ group }: { group: PlaygroundGroup }): JSX.Element => (
  <ServerSection id={groupDomId(group.key)} heading={group.heading} icon={group.icon} desc={group.desc}>
    <div class="api-playground-ops">
      {group.operations.map((op) => (
        <OperationCard op={op} />
      ))}
    </div>
  </ServerSection>
);
