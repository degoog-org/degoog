const NEVER = new Set([
  "javascript:",
  "vbscript:",
  "filesystem:",
  "view-source:",
  "about:",
  "file:",
]);
const ONLY_AS_FILE = new Set(["data:", "blob:"]);
const ANY_PAGE = "https://degoog.invalid/";

export const isUnsafeAddress = (address: string, isFile = false): boolean => {
  if (!URL.canParse(address, ANY_PAGE)) return false;
  const { protocol } = new URL(address, ANY_PAGE);
  return NEVER.has(protocol) || (!isFile && ONLY_AS_FILE.has(protocol));
};
