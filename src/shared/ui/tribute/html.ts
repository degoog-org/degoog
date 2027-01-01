import { escapeAttribute, escapeHtml } from "./escape";
import type { Props, VNode } from "./types";
import { SKIPPED_PROPS, isEventProp } from "./props";
import { childrenOf, goesInside } from "./value";

const VOID_TAGS = new Set([
  "area", "base", "br", "col", "embed", "hr", "img", "input",
  "link", "meta", "param", "source", "track", "wbr",
]);

const EATS_FIRST_LINE_BREAK = new Set(["textarea", "pre"]);
const FIRST_LINE_BREAK = /^\r?\n/;

const _attributes = (tag: string, props: Props): string => {
  let out = "";
  for (const name of Object.keys(props)) {
    if (SKIPPED_PROPS.has(name)) continue;
    if (isEventProp(name) || goesInside(tag, name)) continue;

    const value = props[name];
    if (value == null || value === false) continue;
    if (value === true) {
      out += ` ${name}`;
      continue;
    }
    if (typeof value === "function") continue;
    out += ` ${name}="${escapeAttribute(String(value))}"`;
  }
  return out;
};

export const renderHtml = (node: VNode | VNode[]): string => {
  if (Array.isArray(node)) return node.map(renderHtml).join("");

  switch (node.k) {
    case "text":
      return escapeHtml(node.value);
    case "raw":
      return node.html;
    case "frag":
      return node.children.map(renderHtml).join("");
    case "el": {
      const attrs = _attributes(node.tag, node.props);
      if (VOID_TAGS.has(node.tag)) return `<${node.tag}${attrs}>`;
      const content = childrenOf(node).map(renderHtml).join("");
      const inner =
        EATS_FIRST_LINE_BREAK.has(node.tag) && FIRST_LINE_BREAK.test(content)
          ? `\n${content}`
          : content;
      return `<${node.tag}${attrs}>${inner}</${node.tag}>`;
    }
  }
};
