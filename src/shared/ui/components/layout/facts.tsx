import type { Child } from "../../tribute/types";
import { FactRow } from "./fact-row";

type Fact = [label: Child, value: Child, valueId?: string];

export interface FactsProps {
  items?: Fact[];
  class?: string;
}

export interface CoreFactsProps extends FactsProps {
  variant?: "stats" | "counts" | "ip";
  id?: string;
}

const FACTS_CLASS = "degoog-facts";
const CORE_CLASSES = {
  stats: "settings-stats",
  counts: "settings-type-counts",
  ip: "command-ip-info",
} as const;

const _isEmpty = (value: Child): boolean =>
  value === undefined ||
  value === null ||
  value === "" ||
  typeof value === "boolean";

export const Facts = ({
  items = [],
  variant,
  id,
  class: extra,
}: CoreFactsProps): JSX.Element | null => {
  if (variant === "ip") {
    return (
      <div class={CORE_CLASSES.ip}>
        {items.map(([label, value]) => (
          <FactRow variant="ip" label={label} value={value} />
        ))}
      </div>
    );
  }
  const known = variant ? items : items.filter(([, value]) => !_isEmpty(value));
  if (!variant && known.length === 0) return null;
  const base = variant ? CORE_CLASSES[variant] : FACTS_CLASS;
  return (
    <dl id={id} class={extra ? `${base} ${extra}` : base}>
      {known.map(([label, value, valueId]) => (
        <FactRow label={label} value={value} id={valueId} />
      ))}
    </dl>
  );
};
