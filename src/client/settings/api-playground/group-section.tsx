import { Section } from "../../../shared/ui/components/layout/section";
import type { ApiOperation } from "../../../shared/api-doc";
import { OperationCard } from "./operation-card";

const t = window.scopedT("core");

export interface PlaygroundGroup {
  key: string;
  heading: string;
  desc: string;
  icon: string;
  operations: ApiOperation[];
}

export const groupDomId = (key: string): string => `api-group-${key}`;

export const GroupSection = ({
  group,
}: {
  group: PlaygroundGroup;
}): JSX.Element => (
  <Section
    id={groupDomId(group.key)}
    heading={t(group.heading)}
    icon={group.icon}
    desc={t(group.desc)}
    collapsible={true}
  >
    <div class="api-playground-ops">
      {group.operations.map((op) => (
        <OperationCard op={op} />
      ))}
    </div>
  </Section>
);
