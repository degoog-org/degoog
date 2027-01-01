const _oldOnly = new WeakSet<object>();

/** @deprecated old extension system */
export function keepOldOnly(item: object, oldOnly: boolean | undefined): void {
  if (oldOnly) _oldOnly.add(item);
  else _oldOnly.delete(item);
}

/** @deprecated old extension system */
export const isOldOnly = (item: object): boolean => _oldOnly.has(item);
