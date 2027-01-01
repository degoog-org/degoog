import { Input } from "../../../../shared/ui/components/primitives/input";
import { SettingRow } from "../../shared/rows/setting-row";
import { tr } from "../i18n";

export interface IndexerNumRowProps {
  name: string;
  min: number;
  max?: number;
  unit?: string;
}

export const IndexerNumRow = ({
  name,
  min,
  max,
  unit,
}: IndexerNumRowProps): JSX.Element => (
  <SettingRow
    label={tr(name)}
    desc={tr(`${name}-desc`)}
    forId={`indexer-${name}`}
  >
    <Input
      type="number"
      id={`indexer-${name}`}
      min={min}
      max={max}
      unit={unit}
    />
  </SettingRow>
);
