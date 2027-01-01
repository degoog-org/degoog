import { AsyncLocalStorage } from "node:async_hooks";

/** @deprecated old extension system */
export type Side = "old" | "new";

const _side = new AsyncLocalStorage<Side | undefined>();
const _sides = new WeakMap<object, Side>();

/** @deprecated old extension system */
export const loadingSide = (): Side | undefined => _side.getStore();

/** @deprecated old extension system */
export const pageSide = (): Side => _side.getStore() ?? "new";

/** @deprecated old extension system */
export const onSide = <T>(side: Side | undefined, run: () => T): T =>
  _side.run(side, run);

const _isOnPage = (item: object): boolean => {
  const side = _sides.get(item);
  return !side || side === pageSide();
};

/** @deprecated old extension system */
export const onThisPage = <T extends object>(items: T[]): T[] =>
  items.filter(_isOnPage);

/** @deprecated old extension system */
export const everyVersion = <T>(pick: () => (T | null | undefined)[]): T[] => {
  const found = [...onSide("new", pick), ...onSide("old", pick)];
  return [...new Set(found)].filter((item): item is T => item != null);
};

/** @deprecated old extension system */
export function keepSide(item: object, side: Side | undefined): void {
  if (side) _sides.set(item, side);
  else _sides.delete(item);
}

/** @deprecated old extension system */
export const claimPerSide = (taken: Set<string>, name: string): boolean => {
  const side = loadingSide();
  const claims = (side ? [side] : ["old", "new"]).map(
    (each) => `${each}:${name}`,
  );
  if (claims.some((claim) => taken.has(claim))) return false;
  for (const claim of claims) taken.add(claim);
  return true;
};
