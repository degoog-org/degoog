import { anything, flag, integer, list, record, shape, text } from "../schema";

export const SETTINGS_MAP = anything("settings-map");

export const SETTING_FIELD_BODY = shape(
  { key: text("setting-name", { example: "streamingEnabled" }), value: text("setting-value", { example: "true" }) },
  ["key", "value"],
);

export const TAB_ORDER = shape({ engineTabsOrder: list(text(), "tab-order") }, ["engineTabsOrder"]);

export const SYNC_BODY = shape({ settings: anything("synced-defaults") }, ["settings"]);

export const DEFAULT_ENGINES_BODY = record({ oneOf: [flag(), record(flag())] }, "default-engines");

export const STREAMING_RESPONSE = shape({
  enabled: flag(),
  autoRetry: flag(),
  maxRetries: integer(),
  disabledTypes: list(text()),
  infiniteScroll: flag(),
  panelsMaxWaitMs: integer(),
});

export const LANGUAGES_RESPONSE = shape({ languages: list(text()) });

export const APPEARANCE_RESPONSE = shape({ theme: text() });

export const SHORTCUTS_BODY = shape({ shortcuts: anything("shortcut-bindings") }, ["shortcuts"]);

export const SHORTCUT_SOURCE_BODY = shape(
  { name: text("shortcut-name"), source: text("shortcut-source") },
  ["name", "source"],
);

export const SHORTCUT_SOURCE_PARAMS = shape({ id: text("shortcut-id") }, ["id"]);

export const SHORTCUT_SCAFFOLD_RESPONSE = shape({ source: text() });

export const PROXY_PING_BODY = shape({ urls: list(text(), "proxy-urls") }, ["urls"]);

export const PROXY_TEST_BODY = shape({
  proxyEnabled: text("proxy-enabled", { example: "true" }),
  proxyUrls: text("proxy-url-lines"),
});

export const UPDATE_CHECK_QUERY = shape({ fresh: text("fresh", { enum: ["1"] }) });

export const UPDATE_CHECK_RESPONSE = shape({ newest: text() });

export const LOGO_STATUS_RESPONSE = shape({ status: text(), title: text() });

export const API_KEY_RESPONSE = shape({ key: text(), searchEnabled: flag(), suggestEnabled: flag() });

export const API_KEY_REGENERATED = shape({ key: text() });

export const IP_BODY = shape({ ip: text("ip", { example: "203.0.113.7" }) }, ["ip"]);

export const BLOCKLIST_RESPONSE = shape({ entries: list(anything()), banHours: integer() });

export const VALKEY_STATUS_RESPONSE = shape({ status: text() });
