import { CACHE_SCOPE } from "../../cache/cache";
import { anything, flag, integer, list, oneOf, shape, text } from "../schema";

export const SIGNED_IMAGE_QUERY = shape(
  { url: text("proxy-url"), sig: text("proxy-signature") },
  ["url", "sig"],
);

export const SIGNED_FAVICON_QUERY = shape(
  { domain: text("domain", { example: "example.com" }), sig: text("proxy-signature") },
  ["domain", "sig"],
);

export const FAVICON_REFRESH_BODY = shape({ domain: text("domain", { example: "example.com" }) }, ["domain"]);

export const FAVICON_REFRESH_RESPONSE = shape({ url: text(undefined, { nullable: true }) });

export const CACHE_CLEAR_QUERY = shape({
  scope: oneOf("cache-scope", Object.values(CACHE_SCOPE), { default: CACHE_SCOPE.ALL }),
});

export const CACHE_CLEAR_RESPONSE = shape({ ok: flag(), scope: text(), cleared: list(text()) });

export const ENGINES_RESPONSE = shape({
  engines: list(anything()),
  defaults: anything(),
  bangDefaults: anything(),
  imageQuery: flag(),
});

export const MARKDOWN_RESPONSE = shape({ markdown: text() });

export const WIZARD_RESPONSE = shape({ wizard: flag(), disabled: flag() });

export const WIZARD_BODY = shape({ wizard: flag("wizard") }, ["wizard"]);

export const AUTH_STATE_RESPONSE = shape({
  required: flag(),
  valid: flag(),
  dangerouslyNoPassword: flag(),
  error: text(),
});

export const LOGIN_BODY = shape({ password: text("password", { format: "password" }) }, ["password"]);

export const LOGIN_RESPONSE = shape({ ok: flag(), token: text(undefined, { nullable: true }) });

export const BACKUP_BODY = anything("settings-backup");

export const LOGO_IMAGE_PARAMS = shape(
  { date: text("logo-date", { format: "date" }), id: text("logo-id") },
  ["date", "id"],
);

export const EGG_MATCH_QUERY = shape({ q: text("q", { example: "do a barrel roll" }) }, ["q"]);

export const EGG_MATCH_BODY = shape({ query: text("q", { example: "do a barrel roll" }) }, ["query"]);

export const RATE_LIMIT_RESPONSE = shape({ rateLimitEnabled: flag(), allowed: flag(), retryAfterSec: integer() });

export const VERSION_RESPONSE = shape({ version: text("version", { example: "1.3.0" }) }, ["version"]);
