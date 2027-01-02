export const toLanguageTag = (
  raw: string | null | undefined,
): string | undefined => {
  const tag = raw?.split(/[,;.@]/)[0].trim().replaceAll("_", "-");
  if (!tag) return undefined;
  try {
    return Intl.getCanonicalLocales(tag)[0];
  } catch {
    return undefined;
  }
};
