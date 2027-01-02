export const foldCase = (text: string): string =>
  text.replace(/[İIı]/g, "i").toLowerCase();
