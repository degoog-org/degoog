import { Input } from "../../../shared/ui/components/primitives/input";
import type { ApiOperation } from "../../../shared/api-doc";
import { Button } from "../../../shared/ui/components/primitives/button";
import { Icon } from "../../../shared/ui/components/primitives/icon";
import { SettingGroup } from "../shared/rows/setting-group";
import { SettingRow } from "../shared/rows/setting-row";
import { BodyEditor } from "./body-editor";
import { FieldGroup } from "./field-group";
import { SendLabel } from "./send-label";

const t = window.scopedT("core");

export const OperationForm = ({ op }: { op: ApiOperation }): JSX.Element => {
  const extraId = `api-${op.id}-extra-query`;
  return (
    <div class="api-playground-form">
      {op.description ? <p class="settings-row-desc">{op.description}</p> : null}
      <FieldGroup opId={op.id} location="params" schema={op.params} />
      <FieldGroup opId={op.id} location="query" schema={op.query} />
      <SettingGroup>
        <SettingRow
          variant="stack"
          label={t("api-playground.ui.extra-query")}
          desc={t("api-playground.ui.extra-query-desc")}
          forId={extraId}
        >
          <Input
            type="text"
            id={extraId}
            variant="settings"
            autocomplete="off"
            spellcheck="false"
            placeholder="key=value&other=value"
            data-api-extra-query=""
          />
        </SettingRow>
      </SettingGroup>
      <FieldGroup opId={op.id} location="headers" schema={op.headers} />
      <BodyEditor op={op} />
      <div class="api-playground-actions">
        <Button variant="secondary" data-api-curl="">
          <Icon name="fa-solid fa-terminal" /> {t("api-playground.ui.copy-curl")}
        </Button>
        <Button variant={op.destructive ? "danger" : "primary"} data-api-send="">
          <SendLabel sending={false} />
        </Button>
      </div>
      <div data-api-response=""></div>
    </div>
  );
};
