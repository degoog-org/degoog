import { safeSlug } from "../shared/safe-type";
import { createMutex, type RunExclusive } from "../../utils/cache/mutex";

const _mutexes = new Map<string, RunExclusive>();

export const mutexFor = (type: string): RunExclusive => {
  const key = safeSlug(type);
  let mutex = _mutexes.get(key);
  if (!mutex) {
    mutex = createMutex();
    _mutexes.set(key, mutex);
  }
  return mutex;
};
