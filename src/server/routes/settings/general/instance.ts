import { readFile } from "fs/promises";
import { writeJsonAtomic } from "../../../utils/storage/atomic-json";
import { Hono } from "hono";
import { defaultEnginesFile } from "../../../utils/paths";
import { asBoolean, asString, type SettingValue } from "../../../utils/settings/plugin-settings";
import { resolveLanguages } from "../../../utils/search";
import { syncBlocklist } from "../../../utils/security/bot-trap";
import { readObjectBody } from "../../../utils/hono";
import {
  getInstanceSettings,
  updateInstanceSettings,
} from "../../../utils/settings/server-settings";
import { writeSyncedDefaults } from "../../../utils/settings/synced-settings";
import { COMPAT_SETTING_KEYS } from "../../../extensions/compatibility-layer/registry";
import {
  SETTINGS_SCHEMA,
  coerceSetting,
  type SettingKey,
} from "../../../utils/settings/settings-schema";
import {
  applySettingsBatch,
  isListField,
  reconcileIndexerQueue,
  reloadCompat,
  savedBody,
  writeListField,
  settingsLock,
} from "../../../utils/settings/settings-write";
import { readIndexerLists } from "../../../indexer/config/lists";
import { readDomainLists } from "../../../utils/filtering/domain-lists";
import { logger } from "../../../utils/logger";
import { getRestartState } from "../../../utils/extension-support/restart-state";
import { getValkeyStatus } from "../../../utils/cache/cache-valkey";
import { requestRestart } from "../../../utils/server-lifecycle";
import { settingsAuth } from "../../_guards";
import { trimBigFields } from "./trim-big-fields";
import type { DefaultEngines } from "../../../types/search";
import { apiDoc } from "../../../utils/api-docs/api-doc";
import { OK_RESPONSE } from "../../../utils/api-docs/shapes/common";
import {
  APPEARANCE_RESPONSE,
  DEFAULT_ENGINES_BODY,
  LANGUAGES_RESPONSE,
  SETTINGS_MAP,
  SETTING_FIELD_BODY,
  STREAMING_RESPONSE,
  SYNC_BODY,
  TAB_ORDER,
  VALKEY_STATUS_RESPONSE,
} from "../../../utils/api-docs/shapes/settings";

const router = new Hono();

const PANELS_MAX_WAIT = SETTINGS_SCHEMA.streamingPanelsMaxWaitMs;

const _panelsMaxWait = (raw: SettingValue | undefined): number => {
  const parsed = parseInt(asString(raw), 10);
  return Number.isFinite(parsed) && parsed >= PANELS_MAX_WAIT.min
    ? Math.min(parsed, PANELS_MAX_WAIT.max)
    : Number(PANELS_MAX_WAIT.default);
};

router.get(
  "/api/settings/streaming",
  apiDoc({ access: "public", response: "json", responseSchema: STREAMING_RESPONSE }),
  async (c) => {
    const settings = await getInstanceSettings();
    return c.json({
      enabled: asBoolean(settings.streamingEnabled),
      autoRetry: asBoolean(settings.streamingAutoRetry),
      maxRetries: parseInt(asString(settings.streamingMaxRetries) || "2", 10),
      disabledTypes: asString(settings.streamingDisabledTypes ?? "").split("\n").map(s => s.trim()).filter(Boolean),
      infiniteScroll: asBoolean(settings.infiniteScrollEnabled),
      panelsMaxWaitMs: _panelsMaxWait(settings.streamingPanelsMaxWaitMs),
    });
  },
);

router.get(
  "/api/settings/languages",
  apiDoc({ access: "public", response: "json", responseSchema: LANGUAGES_RESPONSE }),
  async (c) => {
    const settings = await getInstanceSettings();
    return c.json({
      languages: resolveLanguages(
        asBoolean(settings["languagesEnabled"]),
        asString(settings["languages"] ?? ""),
      ),
    });
  },
);

router.get(
  "/api/settings/general",
  apiDoc({ access: "admin", response: "json", responseSchema: SETTINGS_MAP }),
  settingsAuth("GET /api/settings/general"),
  async (c) => {
    const settings = await getInstanceSettings();
    const indexerLists = await readIndexerLists();
    const domainLists = await readDomainLists();
    return c.json(trimBigFields({ ...settings, ...indexerLists, ...domainLists }));
  },
);

router.post(
  "/api/settings/general",
  apiDoc({ access: "admin", body: SETTINGS_MAP, response: "json" }),
  settingsAuth("POST /api/settings/general"),
  async (c) => {
    const body = await readObjectBody<Record<string, string>>(c);
    if (!body) return c.json({ error: "Invalid JSON" }, 400);
    return c.json(await applySettingsBatch(body));
  },
);

router.post(
  "/api/settings/field",
  apiDoc({ access: "admin", body: SETTING_FIELD_BODY, response: "json" }),
  settingsAuth("POST /api/settings/field"),
  async (c) => {
    const body = await readObjectBody<{ key?: string; value?: string }>(c);
    if (!body) return c.json({ error: "Invalid JSON" }, 400);
    const { key, value } = body;
    if (!key || typeof key !== "string" || !(key in SETTINGS_SCHEMA)) {
      return c.json({ error: "Unknown setting" }, 400);
    }
    if (value === undefined || typeof value !== "string") {
      return c.json({ error: "Invalid value" }, 400);
    }
    const coerced = coerceSetting(SETTINGS_SCHEMA[key as SettingKey], value);
    await settingsLock(async () => {
      if (isListField(key)) {
        await writeListField(key, typeof coerced === "string" ? coerced : value);
      } else {
        await updateInstanceSettings({ [key]: coerced });
      }
    });
    await syncBlocklist();
    const indexerUp =
      key === "degoogIndexerEnabled" ? await reconcileIndexerQueue() : true;
    const reloaded = COMPAT_SETTING_KEYS.includes(key) ? await reloadCompat() : true;
    return c.json(savedBody(reloaded, indexerUp));
  },
);

router.get(
  "/api/settings/appearance",
  apiDoc({ access: "public", response: "json", responseSchema: APPEARANCE_RESPONSE }),
  async (c) => {
    const settings = await getInstanceSettings();
    return c.json({
      theme: asString(settings.defaultTheme) || "system",
    });
  },
);

router.get(
  "/api/settings/tab-order",
  apiDoc({ access: "public", response: "json", responseSchema: TAB_ORDER }),
  async (c) => {
    const settings = await getInstanceSettings();
    const order = settings["engineTabsOrder"];
    return c.json({ engineTabsOrder: Array.isArray(order) ? order : [] });
  },
);

router.post(
  "/api/settings/tab-order",
  apiDoc({ access: "admin", body: TAB_ORDER, response: "json", responseSchema: OK_RESPONSE }),
  settingsAuth("POST /api/settings/tab-order"),
  async (c) => {
    const body = await readObjectBody<{ engineTabsOrder?: unknown }>(c);
    if (!body) return c.json({ error: "Invalid JSON" }, 400);
    if (
      !Array.isArray(body.engineTabsOrder) ||
      !body.engineTabsOrder.every((v) => typeof v === "string")
    ) {
      return c.json({ error: "engineTabsOrder must be a string array" }, 400);
    }
    await settingsLock(async () => {
      await updateInstanceSettings({
        engineTabsOrder: body.engineTabsOrder as string[],
      });
    });
    return c.json({ ok: true });
  },
);

router.post(
  "/api/settings/sync",
  apiDoc({ access: "admin", body: SYNC_BODY, response: "json" }),
  settingsAuth("POST /api/settings/sync"),
  async (c) => {
    const body = await readObjectBody<{ settings?: unknown }>(c);
    if (!body) return c.json({ error: "Invalid JSON" }, 400);
    if (!body.settings || typeof body.settings !== "object" || Array.isArray(body.settings)) {
      return c.json({ error: "Missing settings" }, 400);
    }
    if (JSON.stringify(body.settings).length > 64_000) {
      return c.json({ error: "Settings too large" }, 413);
    }
    const settings = await settingsLock(() =>
      writeSyncedDefaults(body.settings as Record<string, unknown>),
    );
    return c.json({ ok: true, settings });
  },
);

router.get(
  "/api/settings/default-engines",
  apiDoc({ access: "admin", response: "json", responseSchema: DEFAULT_ENGINES_BODY }),
  settingsAuth("GET /api/settings/default-engines"),
  async (c) => {
    try {
      const raw = await readFile(defaultEnginesFile(), "utf-8");
      return c.json(JSON.parse(raw));
    } catch (err) {
      logger.debug("settings", "default engines file read failed", err);
      return c.json({});
    }
  },
);

router.post(
  "/api/settings/default-engines",
  apiDoc({
    access: "admin",
    body: DEFAULT_ENGINES_BODY,
    response: "json",
    responseSchema: OK_RESPONSE,
  }),
  settingsAuth("POST /api/settings/default-engines"),
  async (c) => {
    const body = await readObjectBody<DefaultEngines>(c);
    if (!body) return c.json({ error: "Invalid JSON" }, 400);
    await writeJsonAtomic(defaultEnginesFile(), body);
    return c.json({ ok: true });
  },
);

router.get(
  "/api/settings/restart-state",
  apiDoc({ access: "admin", response: "json" }),
  settingsAuth("GET /api/settings/restart-state"),
  async (c) => {
    return c.json(getRestartState());
  },
);

router.get(
  "/api/settings/valkey-status",
  apiDoc({ access: "admin", response: "json", responseSchema: VALKEY_STATUS_RESPONSE }),
  settingsAuth("GET /api/settings/valkey-status"),
  async (c) => {
    return c.json({ status: getValkeyStatus() });
  },
);

router.post(
  "/api/settings/restart",
  apiDoc({ access: "admin", response: "json", responseSchema: OK_RESPONSE, destructive: true }),
  settingsAuth("POST /api/settings/restart"),
  async (c) => {
    requestRestart("admin-triggered restart from general settings");
    return c.json({ ok: true });
  },
);

export default router;
