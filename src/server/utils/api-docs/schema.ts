import type { ApiJson, ApiSchema } from "../../../shared/api-doc";

export const API_FIELDS_KEY = "api-playground.fields";

type Extra = Omit<ApiSchema, "type" | "description">;

const _described = (name: string | undefined): Pick<ApiSchema, "description"> =>
  name ? { description: `${API_FIELDS_KEY}.${name}` } : {};

export const text = (name?: string, extra: Extra = {}): ApiSchema => ({
  type: "string",
  ..._described(name),
  ...extra,
});

export const integer = (name?: string, extra: Extra = {}): ApiSchema => ({
  type: "integer",
  ..._described(name),
  ...extra,
});

export const decimal = (name?: string, extra: Extra = {}): ApiSchema => ({
  type: "number",
  ..._described(name),
  ...extra,
});

export const flag = (name?: string, extra: Extra = {}): ApiSchema => ({
  type: "boolean",
  ..._described(name),
  ...extra,
});

export const oneOf = (name: string | undefined, values: readonly ApiJson[], extra: Extra = {}): ApiSchema => ({
  type: "string",
  ..._described(name),
  enum: values,
  ...extra,
});

export const list = (items: ApiSchema, name?: string, extra: Extra = {}): ApiSchema => ({
  type: "array",
  ..._described(name),
  items,
  ...extra,
});

export const shape = (
  properties: Readonly<Record<string, ApiSchema>>,
  required: readonly string[] = [],
  extra: Extra = {},
): ApiSchema => ({
  type: "object",
  properties,
  ...(required.length ? { required } : {}),
  ...extra,
});

export const record = (values: ApiSchema, name?: string): ApiSchema => ({
  type: "object",
  ..._described(name),
  additionalProperties: values,
});

export const anything = (name?: string): ApiSchema => ({
  type: "object",
  ..._described(name),
  additionalProperties: true,
});
