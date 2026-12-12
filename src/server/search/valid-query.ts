export const isValidQuery = (query: string): boolean =>
  typeof query === "string" && query.trim().length > 0;
