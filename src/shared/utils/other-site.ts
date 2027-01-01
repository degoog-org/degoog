const WEB = /^https?:$/;

export const isOtherSite = (address: string): boolean => {
  const page = globalThis.location?.href;
  if (!page) return false;
  try {
    const { protocol, host } = new URL(address, page);
    return WEB.test(protocol) && host !== new URL(page).host;
  } catch {
    return false;
  }
};
