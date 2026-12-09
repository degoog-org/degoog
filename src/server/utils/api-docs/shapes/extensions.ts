import { anything, flag, shape, text } from "../schema";

const EXTENSION_ID = text("extension-id", { example: "duckduckgo-engine" });

export const EXTENSION_ID_PARAMS = shape({ id: EXTENSION_ID }, ["id"]);

export const EXTENSION_SETTINGS_BODY = anything("extension-settings");

export const EXTENSION_OPTIONS_PARAMS = shape(
  { id: EXTENSION_ID, key: text("setting-key") },
  ["id", "key"],
);

export const EXTENSION_UPLOAD_BODY = shape(
  { key: text("setting-key"), file: text("upload-file", { format: "binary" }) },
  ["key", "file"],
);

export const EXTENSION_UPLOAD_RESPONSE = shape({ ok: flag(), path: text() });

export const EXTENSION_README_RESPONSE = shape({ markdown: text() });

export const TRANSPORT_TEST_PARAMS = shape(
  { name: text("transport-name", { example: "fetch" }) },
  ["name"],
);

export const TRANSPORT_TEST_RESPONSE = shape({ ok: flag(), message: text() });

export const EXTENSIONS_QUERY = shape({ type: text("extension-type", { example: "engine" }) });
