const NESTING_RULE = /^@(media|supports|container|layer|starting-style)\b/i;
const COMMENT = /\/\*[\s\S]*?\*\//g;
const PSEUDO_ELEMENT =
  /^::|^:(?:before|after|first-line|first-letter)(?![\w-])/i;

const NO_SUBJECT = /(?:^|[\s>+~])$/;

type ChangeSelector = (selector: string) => string;

interface SplitSelector {
  selector: string;
  pseudoAt: number;
}

const _afterSkipped = (css: string, at: number): number => {
  if (css[at] === "\\") return at + 2;
  if (css.startsWith("/*", at)) {
    const end = css.indexOf("*/", at + 2);
    return end < 0 ? css.length : end + 2;
  }
  const quote = css[at];
  if (quote !== '"' && quote !== "'") return at;
  let end = at + 1;
  while (end < css.length && css[end] !== quote)
    end += css[end] === "\\" ? 2 : 1;
  return end + 1;
};

function* _plainCharacters(css: string, from = 0): Generator<[number, string]> {
  let at = from;
  while (at < css.length) {
    const next = _afterSkipped(css, at);
    if (next === at) yield [at, css[at++]];
    else at = next;
  }
}

const _lineOf = (css: string, at: number): number =>
  css.slice(0, at).split("\n").length;

const _closingBrace = (css: string, open: number): number => {
  let depth = 0;
  for (const [at, character] of _plainCharacters(css, open)) {
    if (character === "{") depth += 1;
    if (character === "}" && --depth === 0) return at;
  }
  throw new SyntaxError(`line ${_lineOf(css, open)}: this { is never closed`);
};

export const mapSelectors = (css: string, change: ChangeSelector): string => {
  let out = "";
  let start = 0;
  let inside = -1;
  for (const [at, character] of _plainCharacters(css)) {
    if (at <= inside) continue;
    if (character === "}")
      throw new SyntaxError(`line ${_lineOf(css, at)}: this } closes nothing`);
    if (character === ";") {
      out += css.slice(start, at + 1);
      start = at + 1;
    }
    if (character !== "{") continue;
    inside = _closingBrace(css, at);
    const head = css.slice(start, at).replace(COMMENT, "").trim();
    const body = css.slice(at + 1, inside);
    const isRule = !head.startsWith("@");
    out += `\n${isRule ? change(head) : head} {${NESTING_RULE.test(head) ? mapSelectors(body, change) : body}}`;
    start = inside + 1;
  }
  return out + css.slice(start);
};

const _splitSelectors = (list: string): SplitSelector[] => {
  const found: SplitSelector[] = [];
  let depth = 0;
  let start = 0;
  let pseudoAt = -1;
  const close = (end: number): void => {
    found.push({
      selector: list.slice(start, end),
      pseudoAt: pseudoAt < 0 ? end - start : pseudoAt - start,
    });
    start = end + 1;
    pseudoAt = -1;
  };
  for (const [at, character] of _plainCharacters(list)) {
    if (character === "(" || character === "[") depth += 1;
    if (character === ")" || character === "]") depth -= 1;
    if (depth > 0) continue;
    if (character === ",") close(at);
    if (pseudoAt < 0 && PSEUDO_ELEMENT.test(list.slice(at, at + 14)))
      pseudoAt = at;
  }
  close(list.length);
  return found;
};

export const scopeCss = (css: string, box: string): string => {
  const guard = `:where(${box}, ${box} *)`;
  const scope = ({ selector, pseudoAt }: SplitSelector): string => {
    const element = selector.slice(0, pseudoAt).trimStart();
    const pseudo = selector.slice(pseudoAt).trim();
    return pseudo && NO_SUBJECT.test(element)
      ? `${element}*${guard}${pseudo}`
      : `${element.trimEnd()}${guard}${pseudo}`;
  };
  return mapSelectors(css, (list) =>
    _splitSelectors(list).map(scope).join(", "),
  );
};
