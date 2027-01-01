import { Textarea } from "../../../shared/ui/components/primitives/textarea";
import { Input } from "../../../shared/ui/components/primitives/input";
import type { ApiOperation } from "../../../shared/api-doc";
import { SettingGroup } from "../shared/rows/setting-group";
import { SettingRow } from "../shared/rows/setting-row";
import { FieldGroup } from "./field-group";
import { sampleOf } from "./schema";

const t = window.scopedT("core");

const BODYLESS_METHODS = new Set(["GET", "HEAD"]);

const _sampleBody = (op: ApiOperation): string => {
  if (!op.body) return "";
  const sample = sampleOf(op.body);
  return typeof sample === "string" ? sample : JSON.stringify(sample, null, 2);
};

export const BodyEditor = ({ op }: { op: ApiOperation }): JSX.Element | null => {
  if (BODYLESS_METHODS.has(op.method)) return null;
  if (op.bodyType === "form" || op.bodyType === "multipart") {
    return <FieldGroup opId={op.id} location="form" schema={op.body} />;
  }
  const id = `api-${op.id}-body`;
  return (
    <SettingGroup>
      <SettingRow
        variant="stack"
        label={t("api-playground.ui.body")}
        desc={op.body?.description}
        forId={id}
      >
        {op.bodyType === "binary" ? (
          <Input
            type="file"
            id={id}
            class="api-playground-file"
            data-api-body-file=""
          />
        ) : (
          <Textarea
            id={id}
            mono={true}
            rows={8}
            spellcheck="false"
            data-api-body=""
          >
            {_sampleBody(op)}
          </Textarea>
        )}
      </SettingRow>
    </SettingGroup>
  );
};
