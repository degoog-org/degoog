import { renderHtml } from "../../../shared/ui/tribute/html";
import { raw } from "../../../shared/ui/tribute/rawdogit";
import type { VNode } from "../../../shared/ui/tribute/types";

const DOUBLE_BRACE = /\{(?=\{)/g;
const HELD_HTML = /<!--(\d+)-->/g;

const _holdRaw = (node: VNode, held: string[]): VNode => {
  if (node.k === "raw") return raw(`<!--${held.push(node.html) - 1}-->`);
  if (node.k === "text") return node;
  return {
    ...node,
    children: node.children.map((child) => _holdRaw(child, held)),
  };
};

export const print = (node: VNode): string => {
  const held: string[] = [];
  return renderHtml(_holdRaw(node, held))
    .replace(DOUBLE_BRACE, "&#123;")
    .replace(HELD_HTML, (_, index: string) => held[Number(index)]);
};
