import { JPEG_XL_IMAGES } from "../../constants";
import { JPEG_XL_OFF_COOKIE } from "../../../shared/jpeg-xl";
import { idbGetOrThrow } from "../storage/db";

const COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

const _writeCookie = (off: boolean): void => {
  if (!off && !document.cookie.includes(JPEG_XL_OFF_COOKIE)) return;
  const maxAge = off ? COOKIE_MAX_AGE_SECONDS : 0;
  document.cookie = `${JPEG_XL_OFF_COOKIE}=1; path=/; max-age=${maxAge}; samesite=strict`;
};

export async function syncJpegXlCookie(): Promise<void> {
  try {
    _writeCookie((await idbGetOrThrow<boolean>(JPEG_XL_IMAGES)) === false);
  } catch (err) {
    console.warn("[jpeg-xl] could not read the preference", err);
  }
}
