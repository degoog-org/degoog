import { Select } from "../../../../shared/ui/components/primitives/select";
import { Input } from "../../../../shared/ui/components/primitives/input";
import { FileUploadWidget } from "../../../utils/file-upload/file-upload-widget";
import { tr } from "../i18n";

export interface ImportBodyProps {
  engineTypes: string[];
  customTypeValue: string;
  progressHostId: string;
}

export const ImportBody = ({
  engineTypes,
  customTypeValue,
  progressHostId,
}: ImportBodyProps): JSX.Element => (
  <>
    <p>{tr("import-modal-desc")}</p>
    <Select id="indexer-import-type" variant="block">
      {engineTypes.map((engineType) => (
        <option key={engineType} value={engineType}>
          {engineType}
        </option>
      ))}
      <option value={customTypeValue}>{tr("import-type-custom")}</option>
    </Select>
    <Input
      type="text"
      id="indexer-import-custom-type"
      variant="settings"
      style="margin-top:8px"
      hidden={true}
    />
    <div style="margin-top:8px">
      <FileUploadWidget
        inputId="indexer-import-file"
        accept=".db,.sql"
        buttonLabel={tr("import-choose-file")}
        dropLabel={tr("import-drop-hint")}
      />
    </div>
    <div id={progressHostId} style="margin-top:8px"></div>
  </>
);
