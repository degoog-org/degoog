import { JPEG_XL_IMAGES } from "../../constants";
import { JPEG_XL_OFF_COOKIE } from "../../../shared/jpeg-xl";
import { idbGet } from "../storage/db";

const COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

export async function syncJpegXlCookie(): Promise<void> {
  const off = (await idbGet<boolean>(JPEG_XL_IMAGES)) === false;
  if (!off && !document.cookie.includes(JPEG_XL_OFF_COOKIE)) return;
  const maxAge = off ? COOKIE_MAX_AGE_SECONDS : 0;
  document.cookie = `${JPEG_XL_OFF_COOKIE}=1; path=/; max-age=${maxAge}; samesite=strict`;
}
