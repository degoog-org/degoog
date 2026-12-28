export const PROXY_ENV_PLACEHOLDER_RE = /\$\{([A-Za-z_][A-Za-z0-9_]*)\}/g;

const SCHEME_RE = /^[a-z][a-z0-9+.-]*:\/\//i;
const PROXY_SCHEME_RE = /^(?:https?|socks[45ah]*):\/\//i;
const PORT_END_RE = /:\d+\/?$/;

const _asUrl = (line: string): string | null => {
  if (SCHEME_RE.test(line)) return PROXY_SCHEME_RE.test(line) ? line : null;
  return PORT_END_RE.test(line) ? `http://${line}` : null;
};

export const withProxyScheme = (line: string): string => _asUrl(line) ?? line;

export const readsAsProxy = (raw: string): boolean => {
  const url = _asUrl(raw.trim());
  return url !== null && URL.canParse(url) && new URL(url).hostname !== "";
};

export const mayBecomeProxy = (raw: string): boolean =>
  raw.search(PROXY_ENV_PLACEHOLDER_RE) >= 0 || readsAsProxy(raw);
