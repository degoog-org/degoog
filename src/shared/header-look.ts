export const HEADER_TOOLS = "degoog-header-tools";
export const COG_LOOK_ATTR = "data-cog-look";

const ONLY_FOR_THE_COG = new Set([
  "settings-gear",
  "degoog-icon-btn--results-gear",
]);

export const cogLook = (classes: string | null): string[] =>
  (classes ?? "")
    .split(/\s+/)
    .filter((name) => name && !ONLY_FOR_THE_COG.has(name));
