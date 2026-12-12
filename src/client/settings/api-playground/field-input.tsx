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
    return <input type="file" id={id} class="degoog-input api-playground-file" {...data} />;
  }
  const choices = _choices(schema);
  if (choices) {
    const initial = required ? sampleText(schema) : "";
    return (
      <span class="degoog-select-wrap settings-select-wrap">
        <select id={id} class="degoog-input" {...data}>
          {required ? null : <option value=""></option>}
          {choices.map((choice) => (
            <option value={choice} selected={choice === initial}>
              {choice}
            </option>
          ))}
        </select>
      </span>
    );
  }
  if (_isStructured(schema)) {
    return (
      <textarea id={id} class="degoog-input settings-textarea settings-textarea--mono" rows={3} spellcheck="false" {...data}>
        {sampleText(schema)}
      </textarea>
    );
  }
  return (
    <input
      type={schema.format === "password" ? "password" : "text"}
      id={id}
      class="degoog-input"
      autocomplete="off"
      spellcheck="false"
      value={required ? sampleText(schema) : ""}
      placeholder={sampleText(schema)}
      {...data}
    />
  );
};
