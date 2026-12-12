import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import type { ApiOperation } from "../../../src/shared/api-doc";
import type { RequestDraft } from "../../../src/client/settings/api-playground/request";
import { SEARCH_BODY } from "../../../src/server/utils/api-docs/shapes/search";
import { installClientEnv } from "../../helpers/client-env";

const TOKEN = "settings-token-secret";
const API_KEY = "api-key-secret";

const OP: ApiOperation = {
  id: "post-search",
  method: "POST",
  path: "/api/search",
  group: "search",
  source: "core",
  access: "api-key",
  documented: true,
  body: SEARCH_BODY,
};

const DRAFT: RequestDraft = {
  params: {},
  query: {},
  extraQuery: "",
  headers: {},
  form: {},
  body: '{"query":"degoog"}',
  file: null,
};

let restoreEnv = (): void => {};

beforeAll(() => {
  restoreEnv = installClientEnv();
  (globalThis as unknown as { window: Record<string, unknown> }).window.location = { origin: "http://localhost" };
});

afterAll(() => restoreEnv());

const _load = async (): Promise<typeof import("../../../src/client/settings/api-playground/request")> =>
  import("../../../src/client/settings/api-playground/request");

describe("api playground requests", () => {
  test("copied curl commands carry placeholders, never the session token or API key", async () => {
    const { curlOf, prepareRequest } = await _load();
    const request = prepareRequest("", OP, DRAFT, { paesantTest: false, token: TOKEN, apiKey: API_KEY }, new AbortController().signal);
    expect(request.headers["x-settings-token"]).toBe(TOKEN);
    expect(request.headers.Authorization).toBe(`Bearer ${API_KEY}`);
    const curl = curlOf(request);
    expect(curl).not.toContain(TOKEN);
    expect(curl).not.toContain(API_KEY);
  });

  test("sending as a visitor drops every credential", async () => {
    const { prepareRequest } = await _load();
    const request = prepareRequest("", OP, DRAFT, { paesantTest: true, token: TOKEN, apiKey: API_KEY }, new AbortController().signal);
    expect(request.headers["x-settings-token"]).toBeUndefined();
    expect(request.headers.Authorization).toBeUndefined();
    expect(request.init.credentials).toBe("omit");
  });

  test("the prefilled search body leaves engines and image filters to the server", async () => {
    const { sampleOf } = await import("../../../src/client/settings/api-playground/schema");
    const sample = sampleOf(SEARCH_BODY) as Record<string, unknown>;
    expect(sample.query).toBe("degoog");
    expect(sample).not.toHaveProperty("engines");
    expect(sample).not.toHaveProperty("imgType");
  });
});
