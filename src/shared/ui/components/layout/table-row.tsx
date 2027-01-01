import type { Child } from "../../tribute/types";
import { cellClass, type TableColumn } from "./table-column";

export interface TableRowProps {
  cells: Child[];
  columns?: TableColumn[];
}

export const TableRow = ({
  cells,
  columns = [],
}: TableRowProps): JSX.Element => (
  <tr>
    {cells.map((cell, i) => (
      <td class={cellClass(columns[i])}>{cell}</td>
    ))}
  </tr>
);
