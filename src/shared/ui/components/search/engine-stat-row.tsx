import type { Child } from "../../tribute/types";

interface EngineStatRowProps {
  statusClass?: string;
  origin: Child;
  name: string;
  meta: Child;
  children?: Child;
}

export const EngineStatRow = ({
  statusClass,
  origin,
  name,
  meta,
  children,
}: EngineStatRowProps): JSX.Element => (
  <div
    class={statusClass ? `engine-stat-row ${statusClass}` : "engine-stat-row"}
  >
    <div class="engine-stat-info">
      <div class="engine-stat-label degoog-text">
        {origin}
        {name}
      </div>
      <div class="engine-stat-meta degoog-text degoog-text--sm degoog-text--secondary">
        {meta}
      </div>
    </div>
    {children}
  </div>
);
