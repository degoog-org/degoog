import type { Context } from "hono";
import { CSP_HEADER, SVG_CSP } from "../security/content-policy";

export const sendPicture = async (
  c: Context,
  path: string | null | undefined,
  cacheControl?: string,
): Promise<Response> => {
  if (!path) return c.json({ error: "Not found" }, 404);
  const file = Bun.file(path);
  return c.body(await file.arrayBuffer(), 200, {
    "Content-Type": file.type,
    ...(file.type === "image/svg+xml" ? { [CSP_HEADER]: SVG_CSP } : {}),
    ...(cacheControl ? { "Cache-Control": cacheControl } : {}),
  });
};
