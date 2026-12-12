import type { ApiOperation } from "../../../shared/api-doc";
import { JSON_MIME } from "../../../shared/streams/event-stream";

const SETTINGS_TOKEN_HEADER = "x-settings-token";

const FORM_MIME = "application/x-www-form-urlencoded";
const OCTET_MIME = "application/octet-stream";
const TEXT_MIME = "text/plain";
const TOKEN_PLACEHOLDER = "$DEGOOG_SETTINGS_TOKEN";
const API_KEY_PLACEHOLDER = "$DEGOOG_API_KEY";
const PATH_PARAM_RE = /:(\w+)/g;

export interface PlaygroundAuth {
  paesantTest: boolean;
  token: string | null;
  apiKey: string | null;
}

export interface RequestDraft {
  params: Record<string, string>;
  query: Record<string, string>;
  extraQuery: string;
  headers: Record<string, string>;
  form: Record<string, string | File>;
  body: string;
  file: File | null;
}

export interface PreparedRequest {
  url: string;
  init: RequestInit;
  headers: Record<string, string>;
}

const _resolvePath = (path: string, params: Record<string, string>): string =>
  path.replace(PATH_PARAM_RE, (_, name: string) => encodeURIComponent(params[name] ?? ""));

const _queryString = (draft: RequestDraft): string => {
  const search = new URLSearchParams(Object.entries(draft.query).filter(([, value]) => value !== ""));
  new URLSearchParams(draft.extraQuery.trim().replace(/^\?/, "")).forEach((value, key) =>
    search.append(key, value),
  );
  return search.toString();
};

const _filled = (form: RequestDraft["form"]): [string, string | File][] =>
  Object.entries(form).filter(([, value]) => value !== "");

const _bodyOf = (op: ApiOperation, draft: RequestDraft): { body?: BodyInit; contentType?: string } => {
  if (op.method === "GET") return {};
  switch (op.bodyType) {
    case "form":
      return {
        body: new URLSearchParams(
          _filled(draft.form).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
        ),
        contentType: FORM_MIME,
      };
    case "multipart": {
      const data = new FormData();
      for (const [key, value] of _filled(draft.form)) data.append(key, value);
      return { body: data };
    }
    case "binary":
      return draft.file ? { body: draft.file, contentType: OCTET_MIME } : {};
    case "text":
      return { body: draft.body, contentType: TEXT_MIME };
    default:
      return draft.body.trim() ? { body: draft.body, contentType: JSON_MIME } : {};
  }
};

const _authHeaders = (op: ApiOperation, auth: PlaygroundAuth): Record<string, string> => {
  if (auth.paesantTest) return {};
  return {
    ...(auth.token ? { [SETTINGS_TOKEN_HEADER]: auth.token } : {}),
    ...(op.access === "api-key" && auth.apiKey ? { Authorization: `Bearer ${auth.apiKey}` } : {}),
  };
};

export const prepareRequest = (
  base: string,
  op: ApiOperation,
  draft: RequestDraft,
  auth: PlaygroundAuth,
  signal: AbortSignal,
): PreparedRequest => {
  const query = _queryString(draft);
  const { body, contentType } = _bodyOf(op, draft);
  const headers: Record<string, string> = {
    ...(contentType ? { "Content-Type": contentType } : {}),
    ...Object.fromEntries(Object.entries(draft.headers).filter(([, value]) => value !== "")),
    ..._authHeaders(op, auth),
  };
  return {
    url: `${base}${_resolvePath(op.path, draft.params)}${query ? `?${query}` : ""}`,
    headers,
    init: {
      method: op.method,
      headers,
      body,
      signal,
      credentials: auth.paesantTest ? "omit" : "same-origin",
      redirect: op.response === "redirect" ? "manual" : "follow",
    },
  };
};

const _shellQuote = (value: string): string => `'${value.replace(/'/g, `'\\''`)}'`;

const _redacted = (name: string, value: string): string => {
  if (name.toLowerCase() === SETTINGS_TOKEN_HEADER) return TOKEN_PLACEHOLDER;
  if (name.toLowerCase() === "authorization") return `Bearer ${API_KEY_PLACEHOLDER}`;
  return value;
};

const _curlBody = (body: BodyInit | null | undefined): string[] => {
  if (body === undefined || body === null) return [];
  if (typeof body === "string") return [`--data-raw ${_shellQuote(body)}`];
  if (body instanceof FormData) {
    return [...body.entries()].map(([key, value]) =>
      `-F ${_shellQuote(typeof value === "string" ? `${key}=${value}` : `${key}=@${(value as File).name}`)}`,
    );
  }
  if (body instanceof File) return [`--data-binary ${_shellQuote(`@${body.name}`)}`];
  return [`--data-raw ${_shellQuote(String(body))}`];
};

export const curlOf = ({ url, init, headers }: PreparedRequest): string =>
  [
    `curl -X ${init.method ?? "GET"} ${_shellQuote(new URL(url, window.location.origin).href)}`,
    ...Object.entries(headers).map(([name, value]) => `-H ${_shellQuote(`${name}: ${_redacted(name, value)}`)}`),
    ..._curlBody(init.body),
  ].join(" \\\n  ");
