import type { ApiOperation } from "../../../shared/api-doc";
import { Badge } from "../../../shared/ui/components/primitives/badge";
import { Icon } from "../../../shared/ui/components/primitives/icon";
import { OperationBadges } from "./operation-badges";

export const OperationCard = ({ op }: { op: ApiOperation }): JSX.Element => (
  <div class="api-playground-op" data-api-op={op.id}>
    <button type="button" class="api-playground-op-toggle" data-api-toggle="" aria-expanded="false">
      <Badge modifier={`method-${op.method.toLowerCase()}`}>{op.method}</Badge>
      <span class="api-playground-op-text">
        <code class="api-playground-path">{op.path}</code>
        {op.summary ? <span class="api-playground-summary">{op.summary}</span> : null}
      </span>
      <OperationBadges op={op} />
      <Icon name="fa-solid fa-chevron-down api-playground-chevron" />
    </button>
    <div class="api-playground-op-body" data-api-op-body="" hidden={true}></div>
  </div>
);
