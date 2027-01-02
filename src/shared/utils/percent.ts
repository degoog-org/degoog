export const percentOf = (done: number, total: number): number =>
  total > 0
    ? Math.min(100, Math.max(0, Math.round((done / total) * 100) || 0))
    : 0;
