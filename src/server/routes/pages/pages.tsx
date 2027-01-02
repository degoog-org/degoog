import { renderHtml } from "../../../shared/ui/tribute/html";
import { nojsTwinHref } from "../../nojs/links";
import { NoscriptRedirect } from "../../nojs/noscript-redirect";
import { isNojsEnabled } from "../../nojs/settings";
import { canQueryImages } from "../../search/image-query";
import { GateNote } from "./gate-note";
import { REFUSED_LOGIN_PLACE, RefusedLogin } from "./refused-login";
import { TakeoverResultItem } from "./takeover-result";
import { Hono, type Context } from "hono";
import { SETTINGS_TABS } from "../../../shared/settings/settings-tabs";
import {
  getDefaultEngineBangConfig,
  getDefaultEngineConfig,
  listEngines,
} from "../../extensions/engines/catalog";
import { getPageView, type PageView } from "../../extensions/themes/page-view";
import { getThemeHtml } from "../../extensions/themes/registry";
import * as cache from "../../utils/cache/cache";
import { asBoolean } from "../../utils/settings/plugin-settings";
import { getAdminPath, isPublicInstance } from "../../utils/runtime/public-instance";
import {
  adminSettingsPath,
  gandalfAtTheGate,
  hasGeneratedDefaultSettingsPassword,
  isPasswordRequired,
  shouldServeSettingsGate,
  startSettingsLogin,
} from "../settings/settings-auth";
import { ping, verifyToken } from "../../utils/security/link-token";
import { getClientIp } from "../../utils/net/request";
import { getBasePath, getBaseUrl } from "../../utils/net/base-url";
import { getPublicUrl } from "../../utils/net/public-url";
import { FAKE_RESULTS } from "../../../shared/fake-results";
import { getInstanceSettings } from "../../utils/settings/server-settings";
import { settingsAuth } from "../_guards";
import { hasFaviconProviders } from "../../extensions/favicon/registry";
import { hasFaviconSource } from "../../extensions/favicon/source";
import { placeHeaderSlots } from "../../render/header-slots";
import { placeHomeSlots } from "../../render/home-slots";
import { pageVisitor } from "../../render/page-slots";
import { DEFAULT_THEME_DIR, getCoreTranslator } from "../../render/theme-assets";
import {
  beforeHeadEnd,
  subFirst,
} from "../../render/substitute";
import { windowGlobalScript } from "../../render/window-global-script";
import { todaysLogo } from "../../extensions/logos/daily";
import { toDailyLogo } from "../../extensions/logos/present";
import { DAILY_LOGO_GLOBAL } from "../../../shared/daily-logo";
import {
  applyPagePlaceholders,
  buildLayoutPage,
  buildPage,
  buildThemedLayoutPage,
  getLayout,
  getTranslator,
  isFullDocument,
  placeInLayout,
} from "./render";
import { apiDoc } from "../../utils/api-docs/api-doc";
import {
  CACHE_CLEAR_QUERY,
  CACHE_CLEAR_RESPONSE,
  ENGINES_RESPONSE,
} from "../../utils/api-docs/shapes/misc";


const BASE_URL = getBaseUrl();
const BASE_PATH = getBasePath();
const ADMIN_PATH = getAdminPath();
const GANDALF_END = "</pre>";

const router = new Hono();

function buildOpenSearchXml(origin: string): string {
  return `<?xml version="1.0" encoding="UTF-8"?>
<OpenSearchDescription xmlns="http://a9.com/-/spec/opensearch/1.1/">
  <ShortName>degoog</ShortName>
  <Description>Search</Description>
  <InputEncoding>UTF-8</InputEncoding>
  <Image width="16" height="16" type="image/x-icon">${origin}/public/favicon/favicon.ico</Image>
  <Url type="text/html" template="${origin}/search?q={searchTerms}"/>
  <Url type="application/x-suggestions+json" template="${origin}/api/suggest/opensearch?q={searchTerms}"/>
</OpenSearchDescription>`;
}

router.get("/style/v/:token", async (c) => {
  const token = c.req.param("token");
  const ip = getClientIp(c);
  if (ip && verifyToken(token)) ping(ip);
  return new Response("", {
    status: 200,
    headers: { "Content-Type": "text/css", "Cache-Control": "no-store" },
  });
});

const _buildHomePage = async (view: PageView): Promise<string> => {
  const override = await getThemeHtml(view.theme, "index");
  if (!override) return buildLayoutPage("index.html", view);
  if (!isFullDocument(override)) return buildThemedLayoutPage(override, view);
  const t = await getTranslator(view.theme);
  return applyPagePlaceholders(override, t, view);
};

router.get("/", async (c) => {
  const q = c.req.query("q");
  if (q?.trim()) {
    const params = new URLSearchParams(c.req.url.split("?")[1] || "");
    return c.redirect(
      `${BASE_URL || BASE_PATH}/search?${params.toString()}`,
      302,
    );
  }
  const view = await getPageView(c);
  const visitor = pageVisitor(c, view.locale, await gandalfAtTheGate(c));
  const html = _injectIntoHead(
    await placeHeaderSlots(
      await placeHomeSlots(await _buildHomePage(view), visitor),
      visitor,
    ),
    _buildAuthScript(visitor.authenticated),
  );
  return c.html(await _withNojsRedirect(c, await _withDailyLogo(html, view.locale)));
});

const AUTH_GLOBAL = "__DEGOOG_AUTH__";

const _buildAuthScript = (authenticated: boolean): string =>
  windowGlobalScript(AUTH_GLOBAL, { authenticated });

const _buildResultActionsScript = async (authenticated: boolean): Promise<string> => {
  let blockUi = false;
  let replaceUi = false;
  let scoreUi = false;
  if (authenticated) {
    const settings = await getInstanceSettings();
    blockUi = asBoolean(settings.domainBlockUiEnabled);
    replaceUi = asBoolean(settings.domainReplaceUiEnabled);
    scoreUi = asBoolean(settings.domainScoreUiEnabled);
  }
  return windowGlobalScript("__DEGOOG_RESULT_ACTIONS__", {
    authenticated,
    blockUi,
    replaceUi,
    scoreUi,
    refresh: authenticated && hasFaviconProviders(),
  });
};

const _buildFaviconsScript = (): string =>
  windowGlobalScript("__DEGOOG_FAVICONS__", { providers: hasFaviconSource() });

const _injectIntoHead = (html: string, fragment: string): string => {
  if (html.includes("</head>")) {
    return beforeHeadEnd(html, fragment);
  }
  return `${fragment}\n${html}`;
};

const _withDailyLogo = async (html: string, locale?: string): Promise<string> => {
  const today = await todaysLogo();
  if (!today) return html;
  return _injectIntoHead(html, windowGlobalScript(DAILY_LOGO_GLOBAL, toDailyLogo(today, locale)));
};

const _withNojsRedirect = async (c: Context, html: string): Promise<string> => {
  if (!(await isNojsEnabled())) return html;
  return _injectIntoHead(
    html,
    renderHtml(<NoscriptRedirect url={nojsTwinHref(c.req.url)} />),
  );
};

const _buildGateNote = (text: string): string =>
  renderHtml(<GateNote text={text} />);

const _buildSettingsGatePage = async (view: PageView): Promise<string> => {
  const html = await buildPage("settings-gate.html", view);
  const t = await getCoreTranslator();
  const note = hasGeneratedDefaultSettingsPassword()
    ? _buildGateNote(
        t("settings-page.gate.generated-password-note", undefined, view.locale),
      )
    : "";
  return subFirst(html, "__SETTINGS_AUTH_DEFAULT_PASSWORD_NOTE__", note);
};

router.get("/search", async (c) => {
  const view = await getPageView(c);
  const override = await getThemeHtml(view.theme, "search");
  const authenticated = await gandalfAtTheGate(c);
  const actionsScript = await _buildResultActionsScript(authenticated);
  let html: string;
  if (override) {
    if (isFullDocument(override)) {
      const t = await getTranslator(view.theme);
      html = await applyPagePlaceholders(override, t, view);
    } else {
      html = await buildThemedLayoutPage(override, view, "has-results");
    }
  } else {
    html = await buildLayoutPage("search.html", view, "has-results");
  }
  const withScripts = _injectIntoHead(
    await placeHeaderSlots(html, pageVisitor(c, view.locale, authenticated)),
    `${_buildAuthScript(authenticated)}\n${actionsScript}\n${_buildFaviconsScript()}`,
  );
  return c.html(await _withNojsRedirect(c, await _withDailyLogo(withScripts, view.locale)));
});

const _settingsPage = async (c: Context, view: PageView): Promise<Response> => {
  if (!(await shouldServeSettingsGate(c)))
    return c.html(await buildPage("settings.html", view));
  const login = await startSettingsLogin(c);
  if (login instanceof Response) return login;
  if (login === "refused") return c.html(await _buildRefusedLogin(view), 403);
  return c.html(await _buildSettingsGatePage(view));
};

router.get("/settings/", (c) =>
  c.redirect(`${BASE_URL || BASE_PATH}/settings`, 301),
);
router.get("/settings", async (c) => {
  const view = await getPageView(c);
  if (isPublicInstance() || ADMIN_PATH !== "settings")
    return c.html(await buildPage("settings-public.html", view));
  return _settingsPage(c, view);
});

router.get("/settings/:tab", async (c) => {
  if (isPublicInstance() || ADMIN_PATH !== "settings")
    return c.redirect(`${BASE_URL || BASE_PATH}/settings`, 302);
  const tab = c.req.param("tab");
  if (!(SETTINGS_TABS as readonly string[]).includes(tab)) {
    return c.redirect(`${BASE_URL || BASE_PATH}/settings`, 302);
  }
  const view = await getPageView(c);
  return _settingsPage(c, view);
});

const _adminPaths = [ADMIN_PATH].filter((p) => p !== "settings");

for (const ap of _adminPaths) {
  router.get(`/${ap}/`, (c) =>
    c.redirect(`${BASE_URL || BASE_PATH}/${ap}`, 301),
  );

  router.get(`/${ap}`, async (c) => {
    if (isPublicInstance() && !isPasswordRequired())
      return c.notFound();
    const view = await getPageView(c);
    return _settingsPage(c, view);
  });

  router.get(`/${ap}/:tab`, async (c) => {
    if (isPublicInstance() && !isPasswordRequired())
      return c.notFound();
    const tab = c.req.param("tab");
    if (!(SETTINGS_TABS as readonly string[]).includes(tab)) {
      return c.redirect(`${BASE_URL || BASE_PATH}/${ap}`, 302);
    }
    const view = await getPageView(c);
    return _settingsPage(c, view);
  });
}

router.get(
  "/api/engines",
  apiDoc({ access: "public", response: "json", responseSchema: ENGINES_RESPONSE }),
  async (c) => {
    return c.json({
      engines: await listEngines(),
      defaults: getDefaultEngineConfig(),
      bangDefaults: getDefaultEngineBangConfig(),
      imageQuery: await canQueryImages(),
    });
  },
);

router.get("/opensearch.xml", (c) => {
  return c.body(buildOpenSearchXml(getPublicUrl(c)), 200, {
    "Content-Type": "application/opensearchdescription+xml; charset=utf-8",
  });
});

router.post(
  "/api/cache/clear",
  apiDoc({
    access: "admin",
    query: CACHE_CLEAR_QUERY,
    response: "json",
    responseSchema: CACHE_CLEAR_RESPONSE,
    destructive: true,
  }),
  settingsAuth("POST /api/cache/clear"),
  async (c) => {
    const requested = c.req.query("scope") ?? cache.CACHE_SCOPE.ALL;
    if (!cache.isCacheScope(requested)) {
      return c.json(
        {
          error: `Invalid scope. Expected one of: ${Object.values(cache.CACHE_SCOPE).join(", ")}`,
        },
        400,
      );
    }
    const cleared = await cache.clearByScope(requested);
    return c.json({ ok: true, scope: requested, cleared });
  },
);

const renderTakeoverResults = (): string =>
  FAKE_RESULTS.map((result) =>
    renderHtml(<TakeoverResultItem result={result} />),
  ).join("\n");

router.get("/robots-takeover", async (c) => {
  const view = await getPageView(c);
  const override = await getThemeHtml(view.theme, "robots-takeover");
  const raw =
    override ??
    (await Bun.file(
      `${DEFAULT_THEME_DIR}/easter-eggs/robots-takeover.html`,
    ).text());
  const withResults = subFirst(
    raw,
    "__ROBOTS_RESULTS__",
    renderTakeoverResults(),
  );
  const layout = await getLayout(view.theme);
  const html = subFirst(
    subFirst(layout, "__PAGE_CONTENT__", withResults),
    "__BODY_CLASS__",
    'class="has-results"',
  );
  const t = await getTranslator(override ? view.theme : null);
  return c.html(await applyPagePlaceholders(html, t, view));
});

export const build404 = async (view: PageView): Promise<string> => {
  const override = await getThemeHtml(view.theme, "404");
  if (override) return buildThemedLayoutPage(override, view);
  return buildLayoutPage("404.html", view);
};

const _ownGandalf = async (): Promise<string> => {
  const page = await Bun.file(
    `${DEFAULT_THEME_DIR}/easter-eggs/gandalf.html`,
  ).text();
  return subFirst(page, GANDALF_END, `${GANDALF_END}${REFUSED_LOGIN_PLACE}`);
};

const _withRefusedPlace = (page: string): string =>
  page.includes(REFUSED_LOGIN_PLACE) ? page : `${page}${REFUSED_LOGIN_PLACE}`;

const _gandalfPage = async (view: PageView, note: string): Promise<string> => {
  const override = await getThemeHtml(view.theme, "gandalf");
  const page = override ? _withRefusedPlace(override) : await _ownGandalf();
  const t = await getTranslator(override ? view.theme : null);
  return subFirst(
    await placeInLayout(page, view, t),
    REFUSED_LOGIN_PLACE,
    note,
  );
};

export const buildGandalf = (view: PageView): Promise<string> =>
  _gandalfPage(view, "");

const _buildRefusedLogin = async (view: PageView): Promise<string> => {
  const t = await getCoreTranslator();
  return _gandalfPage(
    view,
    renderHtml(
      <RefusedLogin t={t} locale={view.locale} href={adminSettingsPath()} />,
    ),
  );
};

export default router;
