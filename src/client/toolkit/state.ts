export type State = Record<string, unknown>;

const _isPlain = (value: unknown): value is object =>
  Array.isArray(value) ||
  (typeof value === "object" &&
    value !== null &&
    Object.getPrototypeOf(value) === Object.prototype);

const _freeze = (value: unknown): unknown => {
  if (_isPlain(value) && !Object.isFrozen(value))
    Object.values(Object.freeze(value)).forEach(_freeze);
  return value;
};

export const watchedState = (onChange: () => void): State =>
  new Proxy<State>(
    {},
    {
      set: (state, key: string, value) => {
        if (Object.is(state[key], value)) return true;
        state[key] = _freeze(value);
        onChange();
        return true;
      },
    },
  );
