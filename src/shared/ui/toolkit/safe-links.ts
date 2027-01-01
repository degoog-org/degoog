import { isUnsafeAddress } from "../../utils/unsafe-address";
import type { ElementNode, VNode } from "../tribute/types";

const LINKS = new Set(["href", "xlink:href", "action", "formaction"]);
const FRAMES = new Map([
  ["iframe", "src"],
  ["frame", "src"],
  ["embed", "src"],
  ["object", "data"],
]);
const SHOWS_FILES = new Set(["image", "feimage", "link", ...FRAMES.keys()]);
const DOWNLOAD = "download";

const _isGiven = (value: unknown): boolean =>
  value !== undefined && value !== null && value !== false;

const _loadsFile = (tag: string, { props }: ElementNode): boolean =>
  SHOWS_FILES.has(tag) ||
  Object.keys(props).some(
    (name) => name.toLowerCase() === DOWNLOAD && _isGiven(props[name]),
  );

function _dropFrom(node: ElementNode, tell: (text: string) => void): void {
  const tag = node.tag.toLowerCase();
  for (const given of Object.keys(node.props)) {
    const name = given.toLowerCase();
    if (!LINKS.has(name) && FRAMES.get(tag) !== name) continue;
    const address = node.props[given];
    if (
      !_isGiven(address) ||
      !isUnsafeAddress(String(address), _loadsFile(tag, node))
    )
      continue;
    delete node.props[given];
    tell(
      `the ${name} of a <${tag}> is left out, because it runs code or opens a file`,
    );
  }
}

export function dropUnsafeLinks(
  nodes: VNode[],
  tell: (text: string) => void,
): void {
  for (const node of nodes) {
    if (node.k === "text" || node.k === "raw") continue;
    if (node.k === "el") _dropFrom(node, tell);
    dropUnsafeLinks(node.children, tell);
  }
}
