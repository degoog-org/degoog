const _told = new Set<string>();

export function warnOnce(message: string): void {
  if (_told.has(message)) return;
  _told.add(message);
  console.warn(`[extensions] ${message}`);
}
