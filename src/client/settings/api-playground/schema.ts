import type { ApiJson, ApiSchema } from "../../../shared/api-doc";

const MAX_DEPTH = 4;

export interface SchemaField {
  name: string;
  schema: ApiSchema;
  required: boolean;
}

export const fieldsOf = (schema: ApiSchema | undefined): SchemaField[] =>
  Object.entries(schema?.properties ?? {}).map(([name, field]) => ({
    name,
    schema: field,
    required: schema?.required?.includes(name) ?? false,
  }));

export const isBinary = (schema: ApiSchema): boolean => schema.format === "binary";

const _scalarSample = (schema: ApiSchema): ApiJson => {
  switch (schema.type) {
    case "integer":
    case "number":
      return schema.minimum ?? 0;
    case "boolean":
      return false;
    case "array":
      return [];
    case "object":
      return {};
    default:
      return "";
  }
};

export const sampleOf = (schema: ApiSchema | undefined, depth = 0): ApiJson => {
  if (!schema) return null;
  if (schema.example !== undefined) return schema.example;
  if (schema.default !== undefined) return schema.default;
  if (schema.enum?.length) return schema.enum[0] ?? null;
  if (schema.oneOf?.length) return sampleOf(schema.oneOf[0], depth);
  if (schema.type !== "object" || !schema.properties || depth > MAX_DEPTH) return _scalarSample(schema);
  return Object.fromEntries(
    fieldsOf(schema)
      .filter((field) => field.required || (depth === 0 && field.schema.default !== undefined))
      .filter((field) => !isBinary(field.schema))
      .map((field) => [field.name, sampleOf(field.schema, depth + 1)]),
  );
};

export const sampleText = (schema: ApiSchema | undefined): string => {
  const sample = sampleOf(schema);
  if (sample === null || sample === "") return "";
  return typeof sample === "string" ? sample : JSON.stringify(sample);
};

export const typeLabel = (schema: ApiSchema): string => {
  const base = schema.type === "array" && schema.items?.type ? `${schema.items.type}[]` : (schema.type ?? "any");
  return schema.format ? `${base} (${schema.format})` : base;
};
