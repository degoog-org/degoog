import type { ApiOperation } from "../../../shared/api-doc";
import { Badge } from "../../../shared/ui/components/primitives/badge";
import { Icon } from "../../../shared/ui/components/primitives/icon";

const t = window.scopedT("core");

const ACCESS_ICONS: Record<ApiOperation["access"], string> = {
  public: "fa-solid fa-globe",
  admin: "fa-solid fa-lock",
  "api-key": "fa-solid fa-key",
};

export const OperationBadges = ({ op }: { op: ApiOperation }): JSX.Element => (
  <span class="api-playground-flags">
    <Badge modifier="api-muted" tooltip={t(`api-playground.ui.access-${op.access}-desc`)}>
      <Icon name={ACCESS_ICONS[op.access]} /> {t(`api-playground.ui.access-${op.access}`)}
    </Badge>
    {op.destructive ? <Badge modifier="api-error">{t("api-playground.ui.destructive")}</Badge> : null}
    {op.disabled ? <Badge modifier="api-warn">{t("api-playground.ui.disabled")}</Badge> : null}
    {op.documented ? null : (
      <Badge modifier="api-muted" tooltip={t("api-playground.ui.undocumented-desc")}>
        {t("api-playground.ui.undocumented")}
      </Badge>
    )}
  </span>
);
