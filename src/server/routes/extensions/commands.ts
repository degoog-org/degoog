import { type Context, Hono } from "hono";
import {
  getCommandsApiResponse,
  matchBangCommand,
} from "../../extensions/commands/registry";
import { clampCommandPage } from "../../extensions/commands/command-page";
import { normalizeCommandResults } from "../../extensions/commands/command-results";
import { getEngineSearchTypes } from "../../extensions/engines/catalog";
import { parseEngineBangs, planEngineBang } from "../../search/engine-bang";
import { handleSearch } from "../../search/handlers";
import type { CommandResult } from "../../types/extension";
import type {
  EngineConfig,
  SearchBody,
  SearchParams,
  SearchType,
} from "../../types/search";
import { getLocale, readObjectBody } from "../../utils/net/hono";
import { logger } from "../../utils/logger";
import { isDisabled } from "../../utils/settings/plugin-settings";
import { buildSignedProxyUrl } from "../../utils/net/proxy-sign";
import { applyRateLimit } from "../../utils/security/rate-limit";
import { ENGINE_BANGS_FIELD } from "../../../shared/settings/sync";
import { guardApiKey } from "../../utils/security/api-key-guard";
import { parseSearchBody, parseSearchRequest } from "../search/parsers";
import { publicBodyLimit } from "../_guards";
import { gandalfAtTheGate } from "../settings/settings-auth";
import { getClientIp } from "../../utils/net/request";
import { applyFilter, syncVortexSignal } from "../../utils/extension-support/translation-circuit";
import { apiDoc } from "../../utils/api-docs/api-doc";
import {
  COMMANDS_QUERY,
  COMMAND_BODY,
  COMMAND_QUERY,
  COMMAND_RESPONSE,
} from "../../utils/api-docs/shapes/search";
import { withoutSearches } from "../../extensions/known-secrets";

const router = new Hono();

router.get(
  "/api/commands",
  apiDoc({ access: "public", query: COMMANDS_QUERY, response: "json" }),
  async (c) => {
    return c.json(
      await getCommandsApiResponse(
        parseEngineBangs(c.req.query(ENGINE_BANGS_FIELD)),
      ),
    );
  },
);

type CommandRequest = {
  q: string | undefined;
  type: string | undefined;
  page: unknown;
  search: Omit<SearchParams, "query">;
  bangs: EngineConfig;
};

const SEARCH_TYPE_RE = /^[a-z0-9][a-z0-9_-]{0,63}$/i;

const _commandSearchType = (value: unknown): string | undefined =>
  typeof value === "string" && SEARCH_TYPE_RE.test(value.trim())
    ? value.trim()
    : undefined;

const _runCommand = async (
  c: Context,
  { q, type, page: rawPage, search, bangs }: CommandRequest,
): Promise<Response> => {
  if (!q) return c.json({ error: "Missing query parameter 'q'" }, 400);

  const match = matchBangCommand(q);
  if (!match) return c.json({ error: "Unknown command" }, 404);
  const requestedType = type?.trim().replace(/^tab:engine:/, "") || "web";

  if (match.type === "command") {
    if (await isDisabled(match.commandId)) {
      return c.json({ error: "This plugin is disabled" }, 403);
    }
  }

  if (match.type === "engine") {
    if (!match.query.trim())
      return c.json(
        { error: "Missing search query after engine shortcut" },
        400,
      );
    const limitRes = await applyRateLimit(c);
    if (limitRes) return limitRes;
    const authRes = await guardApiKey(c, "apiKeySearchEnabled");
    if (authRes) return authRes;
    const plan = await planEngineBang(match.engineId, bangs, requestedType);
    if (!plan) return c.json({ error: "This engine is disabled" }, 403);
    const searchTypes = await getEngineSearchTypes(match.engineId);
    const response = await handleSearch({
      ...search,
      query: match.query,
      engines: plan.engines,
      searchType: plan.searchType as SearchType,
    });
    return c.json({
      ...response,
      type: "engine",
      engineId: match.engineId,
      primaryType: response.type,
      searchTypes,
    });
  }

  if (match.command.respectRateLimiting) {
    const limitRes = await applyRateLimit(c);
    if (limitRes) return limitRes;
  }

  const page = clampCommandPage(rawPage);

  const clientIp = getClientIp(c);

  const t0 = performance.now();

  const language = await getLocale(c);

  let result: CommandResult;
  try {
    result = await match.command.execute(match.args, {
      clientIp,
      page,
      searchType: requestedType,
      signProxyUrl: buildSignedProxyUrl,
      engines: search.engines,
      bangs,
      locale: language,
      authenticated: await gandalfAtTheGate(c),
    });
  } catch (err) {
    logger.error(
      "plugin",
      `command ${match.commandId} failed`,
      await withoutSearches(err),
    );
    return c.json({ error: "Command failed" }, 500);
  }
  logger.debug(
    "plugin",
    `${match.command.trigger} executed in ${Math.round(performance.now() - t0)}ms`,
  );
  const results = normalizeCommandResults(result.results, match.command.name);
  return c.json({
    type: "command",
    trigger: match.command.trigger,
    title: result.title,
    ...(results ? { results } : {}),
    html: applyFilter(
      match.command.t
        ? syncVortexSignal(result.html, match.command.t, language)
        : result.html,
      `commands/${match.commandId}`,
    ),
    action: result.action,
    page,
    totalPages: result.totalPages ?? 1,
    searchType: _commandSearchType(result.searchType ?? match.command.searchType),
  });
};

router.get(
  "/api/command",
  apiDoc({
    access: "api-key",
    query: COMMAND_QUERY,
    response: "json",
    responseSchema: COMMAND_RESPONSE,
  }),
  async (c) => {
    const { origQ: _origQ, ...search } = parseSearchRequest(c);
    return _runCommand(c, {
      q: c.req.query("q"),
      type: c.req.query("type"),
      page: c.req.query("page"),
      search,
      bangs: parseEngineBangs(c.req.query(ENGINE_BANGS_FIELD)),
    });
  },
);

router.post(
  "/api/command",
  apiDoc({
    access: "api-key",
    body: COMMAND_BODY,
    response: "json",
    responseSchema: COMMAND_RESPONSE,
  }),
  publicBodyLimit,
  async (c) => {
    const body = await readObjectBody<SearchBody>(c);
    if (!body) return c.json({ error: "Invalid JSON" }, 400);
    return _runCommand(c, {
      q: body.query,
      type: body.type,
      page: body.page,
      search: parseSearchBody(body),
      bangs: parseEngineBangs(body.bangs),
    });
  },
);

export default router;
