import type { Context } from "hono";
import { getCookie } from "hono/cookie";
import { JPEG_XL_OFF_COOKIE } from "../../../shared/jpeg-xl";
import { getInstanceSettings } from "../settings/server-settings";
import { booleanSetting } from "../settings/settings-schema";

const JPEG_XL_TYPE = "image/jxl";

export const mayAskForJpegXl = async (c: Context): Promise<boolean> => {
  if (!c.req.header("Accept")?.includes(JPEG_XL_TYPE)) return false;
  if (getCookie(c, JPEG_XL_OFF_COOKIE) === "1") return false;
  return booleanSetting("imageProxyJpegXl", (await getInstanceSettings()).imageProxyJpegXl);
};
