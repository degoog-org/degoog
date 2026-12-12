import type { ApiSchema } from "../../../shared/api-doc";
import { SettingGroup } from "../shared/rows/setting-group";
import type { FieldLocation } from "./field-input";
import { FieldRow } from "./field-row";
import { fieldsOf } from "./schema";

export interface FieldGroupProps {
  opId: string;
  location: FieldLocation;
  schema?: ApiSchema;
}

export const FieldGroup = ({ opId, location, schema }: FieldGroupProps): JSX.Element | null => {
  const fields = fieldsOf(schema);
  if (!fields.length) return null;
  return (
    <SettingGroup>
      {fields.map((field) => (
        <FieldRow opId={opId} location={location} name={field.name} schema={field.schema} required={field.required} />
      ))}
    </SettingGroup>
  );
};
