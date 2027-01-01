import type { Child } from "../../tribute/types";

export interface FactRowProps {
  label: Child;
  value: Child;
  id?: string;
  variant?: "ip";
}

export const FactRow = ({
  label,
  value,
  id,
  variant,
}: FactRowProps): JSX.Element =>
  variant === "ip" ? (
    <div class="ip-row">
      <span class="ip-label">{label}</span>
      <span class="ip-value">{value}</span>
    </div>
  ) : (
    <div>
      <dt>{label}</dt>
      <dd id={id}>{value}</dd>
    </div>
  );
