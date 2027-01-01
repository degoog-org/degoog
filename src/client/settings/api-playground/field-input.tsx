import { Select } from "../../../shared/ui/components/primitives/select";
import { Textarea } from "../../../shared/ui/components/primitives/textarea";
import { Input } from "../../../shared/ui/components/primitives/input";
import type { ApiSchema } from "../../../shared/api-doc";
import { isBinary, sampleText } from "./schema";

export const FIELD_LOCATIONS = ["params", "query", "headers", "form"] as const;

export type FieldLocation = (typeof FIELD_LOCATIONS)[number];

const BOOLEAN_CHOICES = ["true", "false"];

export interface FieldInputProps {
  id: string;
  location: FieldLocation;
  name: string;
  schema: ApiSchema;
  required: boolean;
}

const _choices = (schema: ApiSchema): string[] | null => {
  if (schema.enum?.length) return schema.enum.map((value) => String(value));
  return schema.type === "boolean" ? BOOLEAN_CHOICES : null;
};

const _isStructured = (schema: ApiSchema): boolean =>
  schema.type === "object" || schema.type === "array";

export const FieldInput = ({ id, location, name, schema, required }: FieldInputProps): JSX.Element => {
  const data = { "data-api-in": location, "data-api-name": name };
  if (isBinary(schema)) {
    return <Input type="file" id={id} class="api-playground-file" {...data} />;
  }
  const choices = _choices(schema);
  if (choices) {
    const initial = required ? sampleText(schema) : "";
    return (
      <Select id={id} variant="settings" {...data}>
        {required ? null : <option value=""></option>}
        {choices.map((choice) => (
          <option value={choice} selected={choice === initial}>
            {choice}
          </option>
        ))}
      </Select>
    );
  }
  if (_isStructured(schema)) {
    return (
      <Textarea id={id} mono={true} rows={3} spellcheck="false" {...data}>
        {sampleText(schema)}
      </Textarea>
    );
  }
  return (
    <Input
      type={schema.format === "password" ? "password" : "text"}
      id={id}
      variant="settings"
      autocomplete="off"
      spellcheck="false"
      value={required ? sampleText(schema) : ""}
      placeholder={sampleText(schema)}
      {...data}
    />
  );
};
