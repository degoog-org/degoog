import type { Context } from "hono";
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
import { logger } from "../logger";
import { getLocale } from "../net/hono";
import { API_PATH_PREFIX, listCoreRoutes, type CoreRoute } from "./core-routes";
import { listExtensionRoutes, type ExtensionRoute } from "./extension-routes";

const CORE_OPERATIONS_KEY = "api-playground.operations";

const SETTINGS_GROUP = "settings";

const METHOD_ORDER = ["GET", "POST", "PUT", "PATCH", "DELETE"];

type Say = (text: string) => string;

const _sayWith = (t: Translate | undefined, locale: string): Say =>
  t ? (text) => t(text, undefined, locale) : (text) => text;

const _operationSlug = (method: string, path: string): string =>
  `${method}-${path.replace(API_PATH_PREFIX, "")}`
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

export const coreOperationKey = (method: string, path: string): string =>
  `${CORE_OPERATIONS_KEY}.${_operationSlug(method, path)}`;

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
  settings: SETTINGS_GROUP,
  "server-settings": SETTINGS_GROUP,
  cache: SETTINGS_GROUP,
  "privacy-policy": SETTINGS_GROUP,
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
    id: _operationSlug(route.method, route.path),
    method: route.method,
    path: route.path,
    group,
    source: "core",
    access,
    documented: route.doc !== null,
    easterEgg: group === EASTER_EGG_GROUP,
  };
};

const _extensionDoc = (entry: ExtensionRoute, coreT: Translate, locale: string): ApiDoc | null => {
  const { doc, t } = entry.route;
  if (!doc) return null;
  try {
    return _translateDoc(doc, _sayWith(t ?? coreT, locale));
  } catch (err) {
    logger.warn("api-playground", `ignoring unreadable doc source=${entry.source} id=${entry.sourceId}`, err);
    return null;
  }
};

const _extensionOperation = (entry: ExtensionRoute, coreT: Translate, locale: string): ApiOperation => {
  const { route } = entry;
  const method = route.method.toUpperCase();
  const doc = _extensionDoc(entry, coreT, locale);
  return {
    ...doc,
    id: `${entry.source}-${entry.sourceId}-${_operationSlug(method, route.path)}`,
    method,
    path: entry.path,
    group: entry.sourceId,
    source: entry.source,
    sourceId: entry.sourceId,
    access: route.auth ? "admin" : "public",
    documented: doc !== null,
    disabled: entry.disabled,
    easterEgg: entry.source === "uovadipasqua",
  };
};

const _byPathThenMethod = (a: ApiOperation, b: ApiOperation): number =>
  a.path.localeCompare(b.path) || METHOD_ORDER.indexOf(a.method) - METHOD_ORDER.indexOf(b.method);

const _withUniqueIds = (operations: ApiOperation[]): ApiOperation[] => {
  const seen = new Map<string, number>();
  return operations.map((op) => {
    const count = (seen.get(op.id) ?? 0) + 1;
    seen.set(op.id, count);
    return count === 1 ? op : { ...op, id: `${op.id}-${count}` };
  });
};

const _isPublicOperation = (op: ApiOperation): boolean =>
  op.access !== "admin" &&
  op.documented &&
  !op.disabled &&
  !op.easterEgg &&
  !(op.source === "core" && op.group === SETTINGS_GROUP);

export const buildApiCatalogue = async (locale: string): Promise<ApiCatalogue> => {
  const coreT = await getCoreTranslator();
  const say = _sayWith(coreT, locale);
  const core = listCoreRoutes().map((route) => _coreOperation(route, say));
  const extensions = (await listExtensionRoutes()).map((entry) =>
    _extensionOperation(entry, coreT, locale),
  );
  return {
    version: pkg.version,
    operations: _withUniqueIds([...core.sort(_byPathThenMethod), ...extensions.sort(_byPathThenMethod)]),
  };
};

export const buildPublicApiCatalogue = async (locale: string): Promise<ApiCatalogue> => {
  const catalogue = await buildApiCatalogue(locale);
  return { ...catalogue, operations: catalogue.operations.filter(_isPublicOperation) };
};

export const catalogueResponse = async (
  c: Context,
  build: (locale: string) => Promise<ApiCatalogue>,
): Promise<Response> => {
  try {
    return c.json(await build(getLocale(c) ?? "en"));
  } catch (err) {
    logger.error("api-playground", "catalogue build failed", err);
    return c.json({ error: "Catalogue build failed" }, 500);
  }
};
