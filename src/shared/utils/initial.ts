export const initialOf = (name: string): string =>
  Array.from(name.replace(/[^\p{L}\p{N}]/gu, ""))[0]?.toUpperCase() ?? "";
