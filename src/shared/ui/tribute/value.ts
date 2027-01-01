import { NODE } from "./mark";
import type { ElementNode, PropValue, VNode } from "./types";

const VALUE_GOES_INSIDE = new Set(["select", "textarea"]);

const _textIn = (nodes: VNode[]): string =>
  nodes
    .map((node) =>
      node.k === "text"
        ? node.value
        : node.k === "raw"
          ? ""
          : _textIn(node.children),
    )
    .join("");

const _choose = (nodes: VNode[], value: string): VNode[] =>
  nodes.map((node) => {
    if (node.k === "text" || node.k === "raw") return node;
    if (node.k === "frag" || node.tag !== "option")
      return { ...node, children: _choose(node.children, value) };
    const own = node.props.value ?? _textIn(node.children).trim();
    return {
      ...node,
      props: { ...node.props, selected: String(own) === value },
    };
  });

export const goesInside = (tag: string, name: string): boolean =>
  name === "value" && VALUE_GOES_INSIDE.has(tag);

export const innerValue = ({ tag, props }: ElementNode): PropValue =>
  VALUE_GOES_INSIDE.has(tag) ? (props.value as PropValue) : undefined;

export const childrenOf = (node: ElementNode): VNode[] => {
  const value = innerValue(node);
  if (value === undefined || value === null) return node.children;
  const text = String(value);
  return node.tag === "select"
    ? _choose(node.children, text)
    : [{ [NODE]: true, k: "text", value: text }];
};
