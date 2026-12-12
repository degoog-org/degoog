import type { ApiOperation } from "../../../shared/api-doc";
import { SettingGroup } from "../shared/rows/setting-group";
import { SettingStackRow } from "../shared/rows/setting-stack-row";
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
      <SettingStackRow label={t("api-playground.ui.body")} desc={op.body?.description} forId={id}>
        {op.bodyType === "binary" ? (
          <input type="file" id={id} class="degoog-input api-playground-file" data-api-body-file="" />
        ) : (
          <textarea
            id={id}
            class="degoog-input settings-textarea settings-textarea--mono"
            rows={8}
            spellcheck="false"
            data-api-body=""
          >
            {_sampleBody(op)}
          </textarea>
        )}
      </SettingStackRow>
    </SettingGroup>
  );
};
