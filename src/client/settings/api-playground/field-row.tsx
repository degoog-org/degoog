import type { ApiSchema } from "../../../shared/api-doc";
import { SettingRow } from "../shared/rows/setting-row";
import { FieldInput, type FieldLocation } from "./field-input";
import { typeLabel } from "./schema";

const REQUIRED_MARK = " *";

export interface FieldRowProps {
  opId: string;
  location: FieldLocation;
  name: string;
  schema: ApiSchema;
  required: boolean;
}

const _desc = (schema: ApiSchema): string =>
  [typeLabel(schema), schema.description].filter(Boolean).join(" · ");

export const FieldRow = ({ opId, location, name, schema, required }: FieldRowProps): JSX.Element => {
  const id = `api-${opId}-${location}-${name}`;
  return (
    <SettingRow
      variant="stack"
      label={`${name}${required ? REQUIRED_MARK : ""}`}
      desc={_desc(schema)}
      forId={id}
    >
      <FieldInput
        id={id}
        location={location}
        name={name}
        schema={schema}
        required={required}
      />
    </SettingRow>
  );
};
