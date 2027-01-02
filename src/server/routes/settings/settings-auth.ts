import { Hono, type Context } from "hono";
import { readObjectBody } from "../../utils/net/hono";
import { randomBytes } from "node:crypto";
import { startOldLogin } from "../../extensions/deprecated/login";
import { getMiddleware } from "../../extensions/middleware/registry";
import {
  GATE_KEY,
  GATE_SETTINGS_ID,
} from "../../extensions/middleware/settings-gate";
import {
  asString,
  getSettings,
  isDisabled,
} from "../../utils/settings/plugin-settings";
import {
  getAdminPath,
  isPublicInstance,
} from "../../utils/runtime/public-instance";
import { envTruthy } from "../../utils/runtime/env";
import { logger } from "../../utils/logger";
import { getBasePath } from "../../utils/net/base-url";
import { getPublicUrl } from "../../utils/net/public-url";
import { getClientIp, isHttpsRequest } from "../../utils/net/request";
import {
  TOKEN_TTL_MS,
  checkAuthRate,
  explicitSettingsPasswords,
  forgiveAuthAttempt,
  generateSettingsToken,
  passwordMatches,
  recordAuthFailure,
  tokenStore,
} from "../../utils/settings/settings-tokens";
import {
  ANSI_BLUE,
  ANSI_BOLD,
  ANSI_GREEN,
  ANSI_RESET,
  ANSI_YELLOW,
} from "../../utils/ansi";
import { apiDoc } from "../../utils/api-docs/api-doc";
import { openPage } from "./open-page";
import { AUTH_STATE_RESPONSE, LOGIN_BODY, LOGIN_RESPONSE } from "../../utils/api-docs/shapes/misc";

const router = new Hono();

const COOKIE_NAME = "settings-token";
const GENERATED_PASSWORD = randomBytes(24).toString("base64url");

export const isDangerouslyNoPassword = (): boolean =>
  envTruthy("DEGOOG_DANGEROUSLY_NO_PASSWORD");

const _explicitPasswords = explicitSettingsPasswords;

export const hasGeneratedDefaultSettingsPassword = (): boolean =>
  _explicitPasswords().length === 0 && !isDangerouslyNoPassword();

const ACCENT_BAR = `${ANSI_YELLOW}┃${ANSI_RESET}`;

const _barLine = (text = ""): string => ` ${ACCENT_BAR} ${text}`;

const _envVar = (name: string): string => `${ANSI_BLUE}${name}${ANSI_RESET}`;

const _authBanner = (title: string, lines: string[]): string =>
  [
    "",
    _barLine(`${ANSI_YELLOW}${ANSI_BOLD}${title}${ANSI_RESET}`),
    _barLine(),
    ...lines.map((line) => _barLine(line)),
    "",
  ].join("\n");

const _otherOptionLines = (): string[] => [
  "",
  "Other options:",
  `  - ${_envVar("DEGOOG_PUBLIC_INSTANCE=true")} runs a public instance and`,
  "    auto-locks sensitive admin actions.",
  `  - ${_envVar("DEGOOG_SETTINGS_PATH=<path>")} moves settings away from the`,
  "    default /settings (or /admin) URL.",
];

export function logSettingsPasswordStatus(): void {
  const explicit = _explicitPasswords();
  if (explicit.length > 0) return;
  if (isDangerouslyNoPassword()) {
    console.warn(
      _authBanner("Settings authentication is disabled", [
        `${_envVar("DEGOOG_DANGEROUSLY_NO_PASSWORD")} is enabled, so the settings`,
        "and admin areas are open. Only use this on a trusted local network.",
        ..._otherOptionLines(),
      ]),
    );
    return;
  }
  console.warn(
    _authBanner("Temporary settings password", [
      `${_envVar("DEGOOG_SETTINGS_PASSWORDS")} is not set, so Degoog generated a`,
      "one-off password for this run. Sign in to settings with:",
      "",
      `   ${ANSI_GREEN}${ANSI_BOLD}${GENERATED_PASSWORD}${ANSI_RESET}`,
      "",
      `Set ${_envVar("DEGOOG_SETTINGS_PASSWORDS")} to keep a stable password, or`,
      `set ${_envVar("DEGOOG_DANGEROUSLY_NO_PASSWORD=true")} to disable the gate.`,
      ..._otherOptionLines(),
    ]),
  );
}

const buildSessionCookie = (token: string, secure: boolean): string => {
  const attrs = [
    `${COOKIE_NAME}=${token}`,
    "Path=/",
    "HttpOnly",
    "SameSite=Strict",
    `Max-Age=${TOKEN_TTL_MS / 1000}`,
  ];
  if (secure) attrs.push("Secure");
  return attrs.join("; ");
};

export const adminSettingsPath = (): string => {
  const base = getBasePath();
  const admin = getAdminPath();
  return base ? `${base}/${admin}` : `/${admin}`;
};

function getTokenFromCookie(c: Context): string | undefined {
  const raw = c.req.header("cookie");
  if (!raw) {
    logger.debug("settings-auth", "no cookie header present");
    return undefined;
  }
  const match = raw
    .split(";")
    .find((s) => s.trim().startsWith(COOKIE_NAME + "="));
  if (!match) {
    logger.debug(
      "settings-auth",
      `cookie header present but '${COOKIE_NAME}' not found`,
    );
    return undefined;
  }
  const value = match.split("=")[1]?.trim();
  logger.debug(
    "settings-auth",
    `'${COOKIE_NAME}' cookie found (length: ${value?.length ?? 0})`,
  );
  return value || undefined;
}

const _isLiveToken = (token: string): boolean => {
  const expiresAt = tokenStore.get(token);
  return expiresAt !== undefined && Date.now() <= expiresAt;
};

export function canBalrogPass(c: Context): string | undefined {
  const fromHeader = c.req.header("x-settings-token");
  if (!fromHeader) return getTokenFromCookie(c);
  if (_isLiveToken(fromHeader)) {
    logger.debug("settings-auth", "token source: x-settings-token header");
    return fromHeader;
  }
  return getTokenFromCookie(c) ?? fromHeader;
}

const CROSS_SITE = "cross-site";
const LOGIN_ANSWER = "login";
const REFUSED = "refused";

const _isCrossSite = (c: Context): boolean =>
  c.req.header("sec-fetch-site") === CROSS_SITE;

export async function gandalfAtTheGate(c: Context): Promise<boolean> {
  if (_isCrossSite(c)) {
    logger.debug("settings-auth", `cross-site request refused on ${c.req.path}`);
    return false;
  }
  return gandalf(canBalrogPass(c));
}

export async function guardSettingsRoute(
  c: Context,
  route: string,
): Promise<Response | null> {
  const valid = await gandalfAtTheGate(c);
  if (!valid) {
    logger.debug("settings-auth", `401 on ${route}`);
    return c.json({ error: "You shall not pass!" }, 401);
  }
  return null;
}

const _refusedPath = (): string =>
  `${adminSettingsPath()}?${LOGIN_ANSWER}=${REFUSED}`;

const _callbackUrl = (c: Context): string =>
  `${getPublicUrl(c)}/api/settings/auth/callback`;

const _signIn = (c: Context, response: Response): Response => {
  tokenStore.pruneExpired();
  const sessionToken = generateSettingsToken();
  tokenStore.set(sessionToken, Date.now() + TOKEN_TTL_MS);
  response.headers.append(
    "Set-Cookie",
    buildSessionCookie(sessionToken, isHttpsRequest(c)),
  );
  return response;
};

export type SettingsLoginStart = Response | "password" | "refused";

export const startSettingsLogin = async (
  c: Context,
): Promise<SettingsLoginStart> => {
  const middleware = await getSelectedMiddlewareForSettingsGate();
  if (!middleware) return "password";
  if (c.req.query(LOGIN_ANSWER) === REFUSED) return REFUSED;
  /** @deprecated old extension system */
  if (!middleware.login)
    return (await startOldLogin(middleware, c.req.raw)) ?? "password";
  const answer = await middleware.login.url(c.req.raw, _callbackUrl(c));
  if (answer === null) return REFUSED;
  return answer instanceof Response ? answer : c.redirect(answer);
};

export async function shouldServeSettingsGate(c: Context): Promise<boolean> {
  const required = await isAuthRequired();
  if (!required) return false;
  const token = canBalrogPass(c);
  const valid = await gandalf(token);
  return !valid;
}

function getPasswords(): string[] {
  const explicit = _explicitPasswords();
  if (explicit.length > 0) return explicit;
  if (isDangerouslyNoPassword()) return [];
  return [GENERATED_PASSWORD];
}

export function isPasswordRequired(): boolean {
  return getPasswords().length > 0;
}

export async function gandalf(token: string | undefined): Promise<boolean> {
  if (isPublicInstance() && !isPasswordRequired()) return false;
  const required = await isAuthRequired();
  if (!required) return true;
  if (!token) {
    logger.debug("settings-auth", "token validation failed: no token provided");
    return false;
  }
  const expiresAt = tokenStore.get(token);
  if (!expiresAt) {
    logger.debug(
      "settings-auth",
      `token validation failed: token not found in store (${tokenStore.size()} active tokens)`,
    );
    return false;
  }
  if (Date.now() > expiresAt) {
    tokenStore.delete(token);
    logger.debug("settings-auth", "token validation failed: token expired");
    return false;
  }
  return true;
}

async function getSelectedMiddlewareForSettingsGate(): Promise<
  ReturnType<typeof getMiddleware>
> {
  const settings = await getSettings(GATE_SETTINGS_ID);
  const value = asString(settings[GATE_KEY]).trim();
  if (!value.startsWith("plugin:")) return null;
  const id = value.slice(7);
  const m = getMiddleware(id);
  if (!m) return null;
  const switchId = m.login?.cardId() ?? m.settingsId ?? id;
  return (await isDisabled(switchId)) ? null : m;
}

async function isAuthRequired(): Promise<boolean> {
  if (isPasswordRequired()) return true;
  const settings = await getSettings(GATE_SETTINGS_ID);
  const gate = asString(settings[GATE_KEY]).trim();
  return !!gate;
}

router.get(
  "/api/settings/auth",
  apiDoc({ access: "public", response: "json", responseSchema: AUTH_STATE_RESPONSE }),
  async (c) => {
    if (isPublicInstance() && !isPasswordRequired())
      return c.json({ required: true, valid: false });
    const required = await isAuthRequired();
    if (!required)
      return c.json({
        required: false,
        valid: true,
        dangerouslyNoPassword: isDangerouslyNoPassword(),
        generatedDefaultPassword: false,
      });

    const token = canBalrogPass(c);
    if (await gandalf(token)) return c.json({ required: true, valid: true });

    const m = await getSelectedMiddlewareForSettingsGate();
    if (!m) {
      if (isPasswordRequired()) return c.json({ required: true, valid: false });
      logger.warn(
        "settings-auth",
        "the login for Settings is not loaded or switched off, so nobody can log in",
      );
      return c.json({
        required: true,
        valid: false,
        error: "auth-misconfigured",
      });
    }

    if (m.login)
      return c.json({
        required: true,
        valid: false,
        loginUrl: adminSettingsPath(),
      });
    const result = await m.handle(c.req.raw, { route: "settings-auth" });
    if (result instanceof Response) return result;
    return c.json({ required: true, valid: false });
  },
);

router.get(
  "/api/settings/auth/callback",
  apiDoc({ access: "public", response: "redirect" }),
  async (c) => {
    const m = await getSelectedMiddlewareForSettingsGate();
    if (!m) return c.redirect(adminSettingsPath());
    if (m.login) {
      const answer = await m.login.check(c.req.raw, _callbackUrl(c));
      if (answer === true) return _signIn(c, openPage(adminSettingsPath()));
      if (answer instanceof Response) return answer;
      return c.redirect(_refusedPath());
    }
    const result = await m.handle(c.req.raw, { route: "settings-auth-callback" });
    if (
      result !== null &&
      !(result instanceof Response) &&
      "redirect" in result
    ) {
      return _signIn(c, openPage(result.redirect));
    }
    if (result instanceof Response) return result;
    return c.redirect(_refusedPath());
  },
);

router.post(
  "/api/settings/auth",
  apiDoc({ access: "public", body: LOGIN_BODY, response: "json", responseSchema: LOGIN_RESPONSE }),
  async (c) => {
    if (isPublicInstance() && !isPasswordRequired())
      return c.json({ error: "You shall not pass!" }, 401);
    const ip = getClientIp(c) ?? "unknown";
    const rate = checkAuthRate(ip);
    if (!rate.allowed) {
      logger.warn(
        "settings-auth",
        `auth rate-limited for ${ip} (retry in ${rate.retryAfter}s)`,
      );
      return c.json({ ok: false, error: "Too many attempts" }, 429, {
        "Retry-After": String(rate.retryAfter),
      });
    }
    recordAuthFailure(ip);
    const m = await getSelectedMiddlewareForSettingsGate();
    if (m) {
      forgiveAuthAttempt(ip);
      const result = await m.handle(c.req.raw, { route: "settings-auth-post" });
      if (result instanceof Response) return result;
      return c.json({ ok: false, error: "Use the login flow" }, 400);
    }
    if (!isPasswordRequired()) {
      forgiveAuthAttempt(ip);
      return c.json({ ok: true, token: null });
    }
    const body = await readObjectBody<{ password?: string }>(c);
    if (!body) return c.json({ ok: false }, 400);
    const passwords = getPasswords();
    const candidate = typeof body.password === "string" ? body.password : "";
    if (!candidate || !passwordMatches(candidate, passwords)) {
      return c.json({ ok: false }, 401);
    }
    forgiveAuthAttempt(ip);
    tokenStore.pruneExpired();
    const token = generateSettingsToken();
    tokenStore.set(token, Date.now() + TOKEN_TTL_MS);
    const cookie = buildSessionCookie(token, isHttpsRequest(c));
    return c.json({ ok: true, token }, 200, {
      "Set-Cookie": cookie,
    });
  },
);

export default router;
