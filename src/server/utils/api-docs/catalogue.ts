import pkg from "../../../../package.json";
import {
  EASTER_EGG_GROUP,
  type ApiAccess,
  type ApiCatalogue,
  type ApiDoc,
  type ApiOperation,
  type ApiSchema,
} from "../../../shared/api-doc";
import type { Translate } from "../../types/extension";
import { getCoreTranslator } from "../../render/theme-assets";
import { getBasePath } from "../net/base-url";
import { API_PATH_PREFIX, listCoreRoutes, type CoreRoute } from "./core-routes";
import { listExtensionRoutes, type ExtensionRoute } from "./extension-routes";

export const CORE_OPERATIONS_KEY = "api-playground.operations";

const METHOD_ORDER = ["GET", "POST", "PUT", "PATCH", "DELETE"];

type Say = (text: string) => string;

const _sayWith = (t: Translate | undefined, locale: string): Say =>
  t ? (text) => t(text, undefined, locale) : (text) => text;

export const operationSlug = (method: string, path: string): string =>
  `${method}-${path.replace(API_PATH_PREFIX, "")}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export const coreOperationKey = (method: string, path: string): string =>
  `${CORE_OPERATIONS_KEY}.${operationSlug(method, path)}`;

const CORE_GROUPS: Readonly<Record<string, string>> = {
  search: "search",
  "search-tabs": "search",
  "tab-search": "search",
  "search-bar": "search",
  lucky: "search",
  suggest: "search",
  slots: "search",
  engines: "search",
  command: "commands",
  commands: "commands",
  extensions: "extensions",
  plugins: "extensions",
  themes: "extensions",
  theme: "extensions",
  shortcuts: "extensions",
  compat: "extensions",
  store: "store",
  indexer: "indexer",
  settings: "settings",
  "server-settings": "settings",
  cache: "settings",
  "privacy-policy": "settings",
  proxy: "media",
  favicon: "media",
  logos: "media",
  uovadipasqua: EASTER_EGG_GROUP,
  whodis: EASTER_EGG_GROUP,
};

const FALLBACK_GROUP = "misc";

const _groupOf = (path: string): string =>
  CORE_GROUPS[path.replace(API_PATH_PREFIX, "").split("/")[0] ?? ""] ?? FALLBACK_GROUP;

const _translateSchema = (schema: ApiSchema | undefined, say: Say): ApiSchema | undefined => {
  if (!schema) return undefined;
  const { description, properties, items, oneOf, additionalProperties } = schema;
  return {
    ...schema,
    ...(description ? { description: say(description) } : {}),
    ...(properties
      ? {
          properties: Object.fromEntries(
            Object.entries(properties).map(([key, prop]) => [key, _translateSchema(prop, say) ?? prop]),
          ),
        }
      : {}),
    ...(items ? { items: _translateSchema(items, say) } : {}),
    ...(oneOf ? { oneOf: oneOf.map((variant) => _translateSchema(variant, say) ?? variant) } : {}),
    ...(typeof additionalProperties === "object"
      ? { additionalProperties: _translateSchema(additionalProperties, say) }
      : {}),
  };
};

const _translateDoc = (doc: ApiDoc, say: Say): ApiDoc => ({
  ...doc,
  summary: doc.summary ? say(doc.summary) : undefined,
  description: doc.description ? say(doc.description) : undefined,
  params: _translateSchema(doc.params, say),
  query: _translateSchema(doc.query, say),
  headers: _translateSchema(doc.headers, say),
  body: _translateSchema(doc.body, say),
  responseSchema: _translateSchema(doc.responseSchema, say),
});

const PATH_PARAM_RE = /:(\w+)/g;

const _withPathParams = (path: string, params: ApiSchema | undefined): ApiSchema | undefined => {
  const names = [...path.matchAll(PATH_PARAM_RE)].map(([, name]) => name);
  if (!names.length) return params;
  const declared = params?.properties ?? {};
  return {
    ...params,
    type: "object",
    properties: Object.fromEntries(names.map((name) => [name, declared[name] ?? { type: "string" }])),
    required: names,
  };
};

const _optionalKey = (say: Say, key: string): string | undefined => {
  const text = say(key);
  return text === key ? undefined : text;
};

const _coreOperation = (route: CoreRoute, say: Say): ApiOperation => {
  const key = coreOperationKey(route.method, route.path);
  const { access, ...doc } = route.doc ?? { access: "public" as ApiAccess };
  const translated = _translateDoc(doc, say);
  const group = _groupOf(route.path);
  return {
    ...translated,
    params: _withPathParams(route.path, translated.params),
    summary: _optionalKey(say, `${key}.summary`),
    description: _optionalKey(say, `${key}.description`),
    id: operationSlug(route.method, route.path),
    method: route.method,
    path: route.path,
    group,
    source: "core",
    access,
    documented: route.doc !== null,
    easterEgg: group === EASTER_EGG_GROUP,
  };
};

const _extensionOperation = (entry: ExtensionRoute, coreT: Translate, locale: string): ApiOperation => {
  const { route } = entry;
  const method = route.method.toUpperCase();
  return {
    ...(route.doc ? _translateDoc(route.doc, _sayWith(route.t ?? coreT, locale)) : {}),
    id: `${entry.source}-${entry.sourceId}-${operationSlug(method, route.path)}`,
    method,
    path: entry.path,
    group: entry.sourceId,
    source: entry.source,
    sourceId: entry.sourceId,
    access: route.auth ? "admin" : "public",
    documented: route.doc !== undefined,
    disabled: entry.disabled,
    easterEgg: entry.source === "uovadipasqua",
  };
};

const _byPathThenMethod = (a: ApiOperation, b: ApiOperation): number =>
  a.path.localeCompare(b.path) || METHOD_ORDER.indexOf(a.method) - METHOD_ORDER.indexOf(b.method);

export const buildApiCatalogue = async (locale: string): Promise<ApiCatalogue> => {
  const coreT = await getCoreTranslator();
  const say = _sayWith(coreT, locale);
  const core = listCoreRoutes().map((route) => _coreOperation(route, say));
  const extensions = (await listExtensionRoutes()).map((entry) =>
    _extensionOperation(entry, coreT, locale),
  );
  return {
    version: pkg.version,
    basePath: getBasePath(),
    operations: [...core.sort(_byPathThenMethod), ...extensions.sort(_byPathThenMethod)],
  };
};
