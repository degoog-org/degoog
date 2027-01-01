import { Empty } from "../feedback/empty";
import type { Child } from "../../tribute/types";

export interface ListProps {
  items: Child[];
  empty?: Child;
  class?: string;
}

const LIST_CLASS = "degoog-list";

export const List = ({
  items,
  empty,
  class: extra,
}: ListProps): JSX.Element | null =>
  items.length > 0 ? (
    <ul class={extra ? `${LIST_CLASS} ${extra}` : LIST_CLASS}>
      {items.map((item) => (
        <li>{item}</li>
      ))}
    </ul>
  ) : empty ? (
    <Empty>{empty}</Empty>
  ) : null;
