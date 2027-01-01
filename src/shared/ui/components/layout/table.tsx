import type { Child } from "../../tribute/types";
import { Empty } from "../feedback/empty";
import { asColumn, cellClass, type TableColumn } from "./table-column";
import { TableRow } from "./table-row";

export interface TableProps {
  columns: (Child | TableColumn)[];
  rows?: Child[][];
  empty?: Child;
  label?: string;
  class?: string;
}

export interface CoreTableProps extends TableProps {
  variant?: "manage";
  bodyId?: string;
}

const TABLE_CLASS = "degoog-table degoog-scrollbar";

const _Heading = ({ column }: { column: TableColumn }): JSX.Element => {
  const { label, align: _align, class: _class, ...attributes } = column;
  return (
    <th class={cellClass(column)} {...attributes}>
      {label}
    </th>
  );
};

export const Table = ({
  columns: given,
  rows = [],
  empty,
  label,
  class: extra,
  variant,
  bodyId,
}: CoreTableProps): JSX.Element => {
  const columns = given.map(asColumn);
  const table = (
    <table class={variant === "manage" ? "degoog-manage-table" : undefined}>
      <thead>
        <tr>
          {columns.map((column) => (
            <_Heading column={column} />
          ))}
        </tr>
      </thead>
      <tbody id={bodyId}>
        {rows.map((cells) => (
          <TableRow cells={cells} columns={columns} />
        ))}
        {empty && rows.length === 0 ? (
          <tr key="empty">
            <td colspan={columns.length}>
              <Empty>{empty}</Empty>
            </td>
          </tr>
        ) : null}
      </tbody>
    </table>
  );
  return variant === "manage" ? (
    table
  ) : (
    <div
      class={extra ? `${TABLE_CLASS} ${extra}` : TABLE_CLASS}
      role="region"
      aria-label={label}
      tabindex="0"
    >
      {table}
    </div>
  );
};
