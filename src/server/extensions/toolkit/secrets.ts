import type { SettingField } from "../../../shared/settings/setting-field";
import type { SettingValue } from "../../utils/settings/plugin-settings";

const LONG_ENOUGH = 8;

interface Secret {
  key: string;
  value: string;
}

const _secrets = new WeakMap<object, Secret[]>();

export function keepSecrets(
  ctx: object,
  schema: SettingField[],
  stored: Record<string, SettingValue>,
): void {
  const secrets = schema
    .filter(({ secret, type }) => secret || type === "password")
    .flatMap(({ key }) =>
      [stored[key]].flat().map((value) => ({ key, value })),
    );
  _secrets.set(
    ctx,
    secrets.filter(
      (each): each is Secret =>
        typeof each.value === "string" && each.value !== "",
    ),
  );
}

export const secretIn = (json: string, ctx: object): string | undefined =>
  _secrets.get(ctx)?.find(({ value }) => {
    const quoted = JSON.stringify(value);
    return json.includes(
      value.length < LONG_ENOUGH ? quoted : quoted.slice(1, -1),
    );
  })?.key;
