import { isRecord } from "../../../utils/is-record";
import { isNode } from "../../tribute/mark";
import type { Child, PropValue } from "../../tribute/types";

const ALIGNED = {
  center: "degoog-table-center",
  end: "degoog-table-end",
} as const;

export interface TableColumn {
  label?: Child;
  align?: "start" | keyof typeof ALIGNED;
  class?: string;
  [attribute: string]: PropValue | Child;
}

export const asColumn = (given: Child | TableColumn): TableColumn =>
  isRecord(given) && !isNode(given)
    ? (given as TableColumn)
    : { label: given as Child };

export const cellClass = ({ align, class: extra }: TableColumn = {}):
  | string
  | undefined => {
  const aligned = align && align !== "start" ? ALIGNED[align] : undefined;
  return [aligned, extra].filter(Boolean).join(" ") || undefined;
};
