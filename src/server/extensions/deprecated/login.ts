import { isRecord } from "../../../shared/utils/is-record";
import type { RequestMiddleware } from "../../types/extension";
import { logger } from "../../utils/logger";

const ROUTE = "settings-auth";

const _ask = async (
  middleware: RequestMiddleware,
  request: Request,
): Promise<unknown> => {
  try {
    return await middleware.handle(request, { route: ROUTE });
  } catch (err) {
    logger.debug(ROUTE, `${middleware.id} could not say where to log in`, err);
    return null;
  }
};

/** @deprecated old extension system */
export const startOldLogin = async (
  middleware: RequestMiddleware,
  request: Request,
): Promise<Response | null> => {
  const answer = await _ask(middleware, request);
  if (!(answer instanceof Response)) return null;
  const body: unknown = await answer.json().catch(() => null);
  if (!isRecord(body) || typeof body.loginUrl !== "string") return null;
  const headers = new Headers({ Location: body.loginUrl });
  for (const cookie of answer.headers.getSetCookie())
    headers.append("Set-Cookie", cookie);
  return new Response(null, { status: 302, headers });
};
