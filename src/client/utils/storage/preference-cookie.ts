const COOKIE_MAX_AGE_SECONDS = 365 * 24 * 60 * 60;

export function writePreferenceCookie(name: string, value: string): void {
  if (!value && !document.cookie.includes(name)) return;
  const maxAge = value ? COOKIE_MAX_AGE_SECONDS : 0;
  document.cookie = `${name}=${encodeURIComponent(value)}; path=/; max-age=${maxAge}; samesite=lax`;
}
