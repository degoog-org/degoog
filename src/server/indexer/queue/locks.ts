import { createMutex, type RunExclusive } from "../../utils/cache/mutex";

const _mutexes = new Map<string, RunExclusive>();

export const mutexFor = (type: string): RunExclusive => {
  let mutex = _mutexes.get(type);
  if (!mutex) {
    mutex = createMutex();
    _mutexes.set(type, mutex);
  }
  return mutex;
};
