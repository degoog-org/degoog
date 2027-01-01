export const freshId = (name: string): string =>
  `${name}-${Math.random().toString(36).slice(2)}`;
