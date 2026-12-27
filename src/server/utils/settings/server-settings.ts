import { randomBytes } from "crypto";
import { existsSync } from "fs";
import { readFile } from "fs/promises";
import { createMutex } from "../cache/mutex";
import { logger } from "../logger";
import { serverSettingsFile } from "../paths";
import { writeJsonAtomic } from "../storage/atomic-json";
import { quarantineFile, readJsonOrQuarantineDetailed } from "../storage/read-json";
import {
  INVALIDATE_SCOPE,
  onInvalidate,
  publishInvalidate,
} from "../cache/cache-valkey";
import type { SettingValue } from "./plugin-settings";
import { isRecord } from "../../../shared/utils/is-record";

const WIZARD_ENV_VAR = "DEGOOG_WIZARD";

export const isWizardDisabled = (): boolean =>
  String(process.env[WIZARD_ENV_VAR] ?? "").toLowerCase() === "false";

export type ServerSettingValue = SettingValue;

interface ServerSettings {
  wizard: boolean;
  instanceId: string;
  settings: Record<string, ServerSettingValue>;
  corruptRecoveredAt?: string;
}

const _defaults = (): ServerSettings => ({
  wizard: false,
  instanceId: randomBytes(16).toString("hex"),
  settings: {},
});

let _cache: ServerSettings | null = null;

onInvalidate((payload) => {
  if (payload.scope !== INVALIDATE_SCOPE.SERVER_SETTINGS) return;
  _cache = null;
});

export const clearServerSettingsCache = (): void => {
  _cache = null;
};

export const peekInstanceSettings = (): Record<string, ServerSettingValue> | null =>
  _cache?.settings ?? null;

const _persist = async (settings: ServerSettings): Promise<void> => {
  await writeJsonAtomic(serverSettingsFile(), settings);
};

const INSTANCE_ID_RE = /"instanceId"\s*:\s*("(?:[^"\\\u0000-\u001f]|\\.)*")/;

const _salvageInstanceId = async (backupPath: string): Promise<string | null> => {
  try {
    const match = INSTANCE_ID_RE.exec(await readFile(backupPath, "utf-8"));
    if (!match?.[1]) return null;
    const id: unknown = JSON.parse(match[1]);
    return typeof id === "string" && id.trim() ? id : null;
  } catch {
    return null;
  }
};

const _warnInstanceIdChanged = (newId: string): void => {
  logger.error(
    "server-settings",
    `instanceId was regenerated as ${newId}. Valkey cache under the previous id is orphaned and ` +
      "this node no longer shares cache invalidation with nodes still using the previous id.",
  );
};

const _normalise = (
  parsed: Record<string, unknown>,
  fallbackId: string,
): ServerSettings => ({
  wizard: parsed.wizard === true,
  instanceId:
    typeof parsed.instanceId === "string" && parsed.instanceId.trim()
      ? parsed.instanceId
      : fallbackId,
  settings: isRecord(parsed.settings)
    ? (parsed.settings as Record<string, ServerSettingValue>)
    : {},
  ...(typeof parsed.corruptRecoveredAt === "string"
    ? { corruptRecoveredAt: parsed.corruptRecoveredAt }
    : {}),
});

export const readServerSettings = async (): Promise<ServerSettings> => {
  if (_cache) return _cache;
  const existed = existsSync(serverSettingsFile());
  const { value: parsed, quarantinedAt } = await readJsonOrQuarantineDetailed<
    Partial<ServerSettings>
  >("server-settings", serverSettingsFile());

  if (!isRecord(parsed)) {
    const fresh = _defaults();
    if (existed) {
      const backup =
        quarantinedAt ??
        (await quarantineFile(
          "server-settings",
          serverSettingsFile(),
          new Error("server-settings.json is valid JSON but not an object"),
        ));
      const salvaged = await _salvageInstanceId(backup);
      if (salvaged) {
        fresh.instanceId = salvaged;
        logger.warn("server-settings", `kept instanceId ${salvaged} recovered from ${backup}`);
      } else {
        _warnInstanceIdChanged(fresh.instanceId);
      }
      fresh.corruptRecoveredAt = new Date().toISOString();
      logger.error(
        "server-settings",
        "server-settings.json was unreadable, so search and autocomplete refuse every request " +
          "until it is restored by hand or an admin saves settings again.",
      );
    }
    await _persist(fresh).catch((e) =>
      logger.error(
        "server-settings",
        "failed to write initial server-settings.json",
        e,
      ),
    );
    _cache = fresh;
    return fresh;
  }

  const merged = _normalise(parsed, _defaults().instanceId);
  if (merged.instanceId !== parsed.instanceId) {
    _warnInstanceIdChanged(merged.instanceId);
    await _persist(merged).catch((err) =>
      logger.error(
        "server-settings",
        "failed to persist generated instanceId",
        err,
      ),
    );
  }
  _cache = merged;
  return merged;
};

const _writeMutex = createMutex();

// Replicas sharing the file can leave our cache stale, so writes merge onto what is on disk.
const _readLatest = async (): Promise<ServerSettings> => {
  const cached = await readServerSettings();
  try {
    const parsed: unknown = JSON.parse(await readFile(serverSettingsFile(), "utf-8"));
    if (isRecord(parsed)) return _normalise(parsed, cached.instanceId);
  } catch (err) {
    logger.warn("server-settings", "could not re-read before writing, using cached copy", err);
  }
  return cached;
};

type PatchBuilder = (current: ServerSettings) => Partial<ServerSettings>;

const _mergeAndPersist = async (
  toPatch: PatchBuilder,
): Promise<ServerSettings> => {
  const current = await _readLatest();
  const patch = toPatch(current);
  const next: ServerSettings = {
    wizard: typeof patch.wizard === "boolean" ? patch.wizard : current.wizard,
    instanceId:
      typeof patch.instanceId === "string" && patch.instanceId.trim()
        ? patch.instanceId
        : current.instanceId,
    settings:
      isRecord(patch.settings)
        ? patch.settings
        : current.settings,
    corruptRecoveredAt:
      "corruptRecoveredAt" in patch ? patch.corruptRecoveredAt : current.corruptRecoveredAt,
  };
  await _persist(next);
  _cache = next;
  return next;
};

const _write = async (toPatch: PatchBuilder): Promise<ServerSettings> => {
  const next = await _writeMutex(() => _mergeAndPersist(toPatch));
  await publishInvalidate(INVALIDATE_SCOPE.SERVER_SETTINGS);
  return next;
};

export const writeServerSettings = async (
  patch: Partial<ServerSettings>,
): Promise<ServerSettings> => _write(() => patch);

export const getInstanceSettings = async (): Promise<
  Record<string, SettingValue>
> => {
  const s = await readServerSettings();
  return (s.settings ?? {}) as Record<string, SettingValue>;
};

export const setInstanceSettings = async (
  next: Record<string, ServerSettingValue>,
): Promise<void> => {
  await writeServerSettings({ settings: next });
};

export const updateInstanceSettings = async (
  patch: Record<string, ServerSettingValue>,
): Promise<void> => {
  await _write((current) => ({ settings: { ...current.settings, ...patch } }));
};

export const getInstanceId = async (): Promise<string> => {
  const s = await readServerSettings();
  return s.instanceId;
};

export const didServerSettingsLoadFail = async (): Promise<boolean> =>
  !!(await readServerSettings()).corruptRecoveredAt;

export const acknowledgeServerSettingsRecovery = async (): Promise<void> => {
  if (!(await didServerSettingsLoadFail())) return;
  await writeServerSettings({ corruptRecoveredAt: undefined });
  logger.info("server-settings", "settings saved by an admin, search and autocomplete are open again");
};
