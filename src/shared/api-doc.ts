export type ApiJson =
  | string
  | number
  | boolean
  | null
  | ApiJson[]
  | { [key: string]: ApiJson };

export const API_SCHEMA_TYPES = [
  "string",
  "number",
  "integer",
  "boolean",
  "object",
  "array",
] as const;

export type ApiSchemaType = (typeof API_SCHEMA_TYPES)[number];

export interface ApiSchema {
  type?: ApiSchemaType;
  description?: string;
  enum?: readonly ApiJson[];
  default?: ApiJson;
  example?: ApiJson;
  format?: string;
  minimum?: number;
  maximum?: number;
  nullable?: boolean;
  properties?: Readonly<Record<string, ApiSchema>>;
  required?: readonly string[];
  items?: ApiSchema;
  additionalProperties?: boolean | ApiSchema;
  oneOf?: readonly ApiSchema[];
}

export const API_BODY_TYPES = ["json", "form", "multipart", "text", "binary"] as const;

export type ApiBodyType = (typeof API_BODY_TYPES)[number];

export const API_RESPONSE_TYPES = [
  "json",
  "sse",
  "html",
  "text",
  "css",
  "javascript",
  "xml",
  "image",
  "binary",
  "redirect",
] as const;

export type ApiResponseType = (typeof API_RESPONSE_TYPES)[number];

export const API_ACCESS_LEVELS = ["public", "admin", "api-key"] as const;

export type ApiAccess = (typeof API_ACCESS_LEVELS)[number];

export interface ApiDoc {
  summary?: string;
  description?: string;
  params?: ApiSchema;
  query?: ApiSchema;
  headers?: ApiSchema;
  body?: ApiSchema;
  bodyType?: ApiBodyType;
  response?: ApiResponseType;
  responseSchema?: ApiSchema;
  destructive?: boolean;
}

export interface CoreApiDoc extends ApiDoc {
  access: ApiAccess;
}

export const API_SOURCE_KINDS = ["core", "plugin", "engine", "uovadipasqua"] as const;

export type ApiSourceKind = (typeof API_SOURCE_KINDS)[number];

export interface ApiOperation extends ApiDoc {
  id: string;
  method: string;
  path: string;
  group: string;
  source: ApiSourceKind;
  sourceId?: string;
  access: ApiAccess;
  documented: boolean;
  disabled?: boolean;
  easterEgg?: boolean;
}

export interface ApiCatalogue {
  version: string;
  operations: ApiOperation[];
}

export const EASTER_EGG_GROUP = "easter-eggs";

export const API_PLAYGROUND_ROUTE = "/api/settings/api-playground";

export const API_DOCS_ROUTE = "/api/docs";
