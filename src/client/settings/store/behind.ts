import { fetchBehind } from "./api";
import type { StoreContext, StoreState } from "../../types/store-tab";

export function settleBehind(state: StoreState, key: string): void {
  delete state.behind[key];
  state.behindSettled.add(key);
}

export function settleAllBehind(state: StoreState): void {
  state.behind = {};
  state.behindRun++;
}

export async function loadBehind(ctx: StoreContext): Promise<void> {
  const { state } = ctx;
  const run = ++state.behindRun;
  state.behindSettled.clear();
  const behind = await fetchBehind(ctx.getToken).catch((err) => {
    console.debug("[store] status check failed", err);
    return null;
  });
  if (!behind || run !== state.behindRun) return;
  for (const key of state.behindSettled) delete behind[key];
  state.behind = behind;
  ctx.render();
}
