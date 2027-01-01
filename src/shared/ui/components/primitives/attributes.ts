import type { Props } from "../../tribute/types";

export const attributesWithClass = (
  props: Record<string, unknown>,
  className: string,
  looks: readonly string[],
): Props => {
  const out: Props = looks.some((name) => props[name] !== undefined)
    ? {}
    : { class: "" };
  for (const [name, value] of Object.entries(props)) {
    if (name === "children" || value === undefined) continue;
    out[looks.includes(name) ? "class" : name] = value as Props[string];
  }
  out.class = className;
  return out;
};
