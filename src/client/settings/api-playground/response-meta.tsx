import { Badge } from "../../../shared/ui/components/primitives/badge";

const t = window.scopedT("core");

export interface ResponseMetaProps {
  status: string;
  modifier: string;
  elapsedMs: number;
  contentType: string;
}

export const ResponseMeta = ({ status, modifier, elapsedMs, contentType }: ResponseMetaProps): JSX.Element => (
  <div class="api-playground-meta">
    <Badge modifier={modifier}>{status}</Badge>
    <span>{`${elapsedMs} ms`}</span>
    <span>{contentType || t("api-playground.ui.no-content-type")}</span>
  </div>
);
