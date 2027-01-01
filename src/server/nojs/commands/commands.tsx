import { renderHtml } from "../../../shared/ui/tribute/html";
import { SlotPanel } from "../../../shared/ui/components/search/slot-panel";
import { CommandNotice } from "./command-notice";
import type { BangMatch } from "../../extensions/commands/registry";
import type { CommandContext, Translate } from "../../types/extension";
import { isToolkitPart } from "../../extensions/toolkit/parts";
import { ResultsMeta } from "../results-meta";
import { logger } from "../../utils/logger";
import { isDisabled } from "../../utils/settings/plugin-settings";
import { proxyHtmlImages, buildSignedProxyUrl } from "../../utils/net/proxy-sign";
import { syncVortexSignal } from "../../utils/extension-support/translation-circuit";
import { withoutSearches } from "../../extensions/known-secrets";

type NojsCommandMatch = Extract<BangMatch, { type: "command" }>;

interface NojsCommandRender {
  html: string;
  meta?: string;
  totalPages: number;
}

const _panel = (id: string, title: string, html: string): string =>
  renderHtml(<SlotPanel variant="command" id={id} title={title} html={html} />);

const _notice = (id: string, message: string): string =>
  _panel(id, "", renderHtml(<CommandNotice message={message} />));

export const renderNojsCommand = async (
  match: NojsCommandMatch,
  clientIp: string | undefined,
  locale: string,
  t: Translate,
  page: number,
  authenticated: boolean,
): Promise<NojsCommandRender> => {
  const notice = (key: string): NojsCommandRender => ({
    html: _notice(match.commandId, String(t(key, undefined, locale))),
    totalPages: 1,
  });

  if (await isDisabled(match.commandId)) {
    return notice("nojs.command-disabled");
  }
  if (match.command.supportsNojs !== true) {
    return notice("nojs.command-unsupported");
  }

  const context: CommandContext = {
    clientIp,
    page,
    signProxyUrl: buildSignedProxyUrl,
    nojs: true,
    locale,
    authenticated,
  };
  try {
    const t0 = performance.now();
    const result = await match.command.execute(match.args, context);
    logger.debug(
      "plugin",
      `${match.command.trigger} executed in ${Math.round(performance.now() - t0)}ms for nojs`,
    );
    const html = proxyHtmlImages(
      match.command.t
        ? syncVortexSignal(result.html, match.command.t, locale)
        : result.html,
    );
    const title = result.title ?? "";
    const totalPages =
      result.totalPages && result.totalPages > 0 ? result.totalPages : 1;
    if (isToolkitPart(match.command)) {
      return {
        html,
        meta: renderHtml(<ResultsMeta text={title} />),
        totalPages,
      };
    }
    return { html: _panel(match.commandId, title, html), totalPages };
  } catch (err) {
    logger.error(
      "nojs",
      `command ${match.commandId} failed`,
      await withoutSearches(err),
    );
    return notice("nojs.command-failed");
  }
};
