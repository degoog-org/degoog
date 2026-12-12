import { Hono, type Context } from "hono";
import { readObjectBody } from "../../utils/net/hono";
import { gandalfAtTheGate } from "../settings/settings-auth";
import {
  compatLayer,
  isLayerOn,
  type CompatLayerDef,
} from "../../extensions/compatibility-layer/registry";
import { COMPAT_ADD_PATH, CompatAction } from "../../../shared/engines/compat-layers";
import { ReloadMode, reloadSync } from "../../extensions/store/reload-sync";
import { ExtensionStoreType } from "../../types/extension";
import { scrubLog } from "../../extensions/compatibility-layer/scrub-log";
import { logger } from "../../utils/logger";
import { apiDoc } from "../../utils/api-docs/api-doc";
import { OK_RESPONSE } from "../../utils/api-docs/shapes/common";
import {
  COMPAT_CODE_BODY,
  COMPAT_ENGINES_RESPONSE,
  COMPAT_LAYER_PARAMS,
  COMPAT_SOURCE_BODY,
} from "../../utils/api-docs/shapes/store";

const NS = "compat-engines";

const router = new Hono();

interface Resolved {
  layer: CompatLayerDef;
}

const _guard = async (c: Context): Promise<Response | Resolved> => {
  if (!(await gandalfAtTheGate(c)))
    return c.json({ error: "You shall not pass!" }, 401);
  const layer = compatLayer(c.req.param("layer") ?? "");
  if (!layer) return c.json({ error: "Unknown compatibility layer" }, 404);
  if (!(await isLayerOn(layer)))
    return c.json({ error: `${layer.label} compatibility layer is disabled` }, 404);
  return { layer };
};

const _isDenied = (result: Response | Resolved): result is Response =>
  result instanceof Response;

const _refresh = async (code: string): Promise<void> => {
  try {
    await reloadSync(ExtensionStoreType.Engine, ReloadMode.Bust);
  } catch (err) {
    logger.warn(NS, `engine reload after ${code} failed, restart to pick it up`, err);
  }
};

const _codeFrom = async (c: Context): Promise<string> => {
  const body = await readObjectBody<{ code?: unknown }>(c);
  return typeof body?.code === "string" ? body.code.trim() : "";
};

const ACTIONS: Record<CompatAction, keyof CompatLayerDef> = {
  [CompatAction.Install]: "install",
  [CompatAction.Update]: "update",
  [CompatAction.Uninstall]: "uninstall",
};

const FAILURES: Record<CompatAction, string> = {
  [CompatAction.Install]: "Install failed",
  [CompatAction.Update]: "Update failed",
  [CompatAction.Uninstall]: "Uninstall failed",
};

router.get(
  "/api/compat/:layer/engines",
  apiDoc({
    access: "admin",
    params: COMPAT_LAYER_PARAMS,
    response: "json",
    responseSchema: COMPAT_ENGINES_RESPONSE,
  }),
  async (c) => {
    const result = await _guard(c);
    if (_isDenied(result)) return result;
    return c.json({ engines: await result.layer.listItems() });
  },
);

const _mutate = (action: CompatAction) => async (c: Context) => {
  const result = await _guard(c);
  if (_isDenied(result)) return result;
  const { layer } = result;
  const code = await _codeFrom(c);
  if (!code) return c.json({ error: "Missing code" }, 400);
  const run = layer[ACTIONS[action]] as (code: string) => Promise<void>;
  try {
    await layer.lock(async () => {
      await run(code);
      await _refresh(code);
    });
    return c.json({ ok: true });
  } catch (e) {
    logger.warn(NS, `${layer.label} ${action} of ${scrubLog(code)} failed`, e);
    const message = e instanceof Error ? e.message : FAILURES[action];
    return c.json({ error: message }, 400);
  }
};

for (const action of Object.values(CompatAction)) {
  router.post(
    `/api/compat/:layer/${action}`,
    apiDoc({
      access: "admin",
      params: COMPAT_LAYER_PARAMS,
      body: COMPAT_CODE_BODY,
      response: "json",
      responseSchema: OK_RESPONSE,
      destructive: action === CompatAction.Uninstall,
    }),
    _mutate(action),
  );
}

const _sourceFrom = async (c: Context): Promise<string> => {
  const body = await readObjectBody<{ source?: unknown }>(c);
  return typeof body?.source === "string" ? body.source.trim() : "";
};

router.post(
  `/api/compat/:layer/${COMPAT_ADD_PATH}`,
  apiDoc({
    access: "admin",
    params: COMPAT_LAYER_PARAMS,
    body: COMPAT_SOURCE_BODY,
    response: "json",
  }),
  async (c) => {
    const result = await _guard(c);
    if (_isDenied(result)) return result;
    const { layer } = result;
    const add = layer.add;
    if (!add) return c.json({ error: `${layer.label} engines can only be installed from the list` }, 404);
    const source = await _sourceFrom(c);
    if (!source) return c.json({ error: "Missing source" }, 400);
    try {
      const code = await layer.lock(async () => {
        const added = await add(source);
        await _refresh(added);
        return added;
      });
      return c.json({ ok: true, code });
    } catch (e) {
      logger.warn(NS, `${layer.label} add from ${scrubLog(source)} failed`, e);
      return c.json({ error: e instanceof Error ? e.message : "Add failed" }, 400);
    }
  },
);

export default router;
