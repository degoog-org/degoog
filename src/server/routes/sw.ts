import { Hono } from "hono";
import pkg from "../../../package.json";
import {
  CAUGHT_SEARCH_HASH,
  CAUGHT_SEARCH_KEY,
  DB_NAME,
  DB_VERSION,
  STORE_NAME,
} from "../../shared/browser-store";
import { POST_METHOD_ENABLED } from "../../shared/settings/sync";

const WORKER_VALUES: Record<string, string> = {
  __APP_VERSION__: pkg.version,
  __DB_NAME__: DB_NAME,
  __DB_VERSION__: String(DB_VERSION),
  __STORE_NAME__: STORE_NAME,
  __POST_METHOD_KEY__: POST_METHOD_ENABLED,
  __CAUGHT_SEARCH_KEY__: CAUGHT_SEARCH_KEY,
  __CAUGHT_SEARCH_HASH__: CAUGHT_SEARCH_HASH,
};

const router = new Hono();

router.get("/sw.js", async () => {
  const body = await Bun.file("src/public/sw.js").text();
  const out = Object.entries(WORKER_VALUES).reduce(
    (text, [name, value]) => text.replaceAll(name, value),
    body,
  );
  return new Response(out, {
    headers: {
      "Content-Type": "application/javascript",
      "Service-Worker-Allowed": "/",
    },
  });
});

export default router;
