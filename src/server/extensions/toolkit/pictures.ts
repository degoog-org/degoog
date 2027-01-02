import { load } from "cheerio";
import { escapeAttribute } from "../../../shared/ui/tribute/escape";
import { logger } from "../../utils/logger";
import { getBaseUrl } from "../../utils/net/base-url";
import { buildSignedProxyUrl } from "../../utils/net/proxy-sign";

const OWN = "degoog.invalid";
const OWN_PAGES = [`https://${OWN}/`, `http://${OWN}/`];

const PICTURE_ATTRIBUTES: Record<string, string[]> = {
  img: ["src"],
  input: ["src"],
  video: ["poster"],
  image: ["href", "xlink:href"],
  feimage: ["href", "xlink:href"],
};
const SET_TAGS = ["img", "source"];
const CSS_ATTRIBUTES = ["style", "fill", "mask", "filter", "clip-path"];
const OTHER_LOADS: Record<string, string[]> = {
  video: ["src"],
  audio: ["src"],
  source: ["src"],
  track: ["src"],
  iframe: ["src", "srcdoc"],
  frame: ["src"],
  embed: ["src"],
  object: ["data"],
  link: ["href"],
  script: ["src"],
};

const SET_ADDRESS = /([^\s,]+(?:,+[^\s,]+)*)([^,]*)/g;
const CSS_ADDRESS =
  /url\(\s*([^"'()\s]+)\s*(?:\)|$)|(?<!=\s*|content\s*:\s*)(["'])(.*?)(?:\2|$)/gis;
const CSS_ESCAPE = /\\(?:([\da-f]{1,6})\s?|([^\n]))/gi;
const DOUBLE_BRACE = /\{(?=\{)/g;
const UNFINISHED_TAG = /<[a-z][^<>]*$/i;
const LAST_CODE_POINT = 0x10ffff;

type Change = (value: string) => string;

const _told = new Set<string>();

function _tellOtherLoad(folder: string, tag: string): void {
  const place = `${folder}: <${tag}>`;
  if (_told.has(place)) return;
  _told.add(place);
  logger.warn(
    "extensions",
    `${place} loads something straight from another site, and that site sees the visitor's address. Only pictures go through degoog on their own`,
  );
}

const _ownHost = (): string => URL.parse(getBaseUrl())?.host ?? OWN;

const _outside = (address: string): string | undefined => {
  const own = [OWN, _ownHost()];
  return OWN_PAGES.map((page) => URL.parse(address, page)).find(
    (url) => url && /^https?:$/.test(url.protocol) && !own.includes(url.host),
  )?.href;
};

const _signed: Change = (address) => {
  const outside = _outside(address);
  return outside ? buildSignedProxyUrl(outside) : address;
};

const _signedSet: Change = (set) =>
  set.replace(
    SET_ADDRESS,
    (_, address: string, size: string) => `${_signed(address)}${size}`,
  );

const _signedCss: Change = (css) =>
  css.replace(
    CSS_ADDRESS,
    (found, bare?: string, _quote?: string, quoted?: string) => {
      const address = bare ?? quoted ?? "";
      if (!_outside(address)) return found;
      return bare ? `url("${_signed(address)}")` : `"${_signed(address)}"`;
    },
  );

const _withoutEscapes: Change = (css) =>
  css.replace(CSS_ESCAPE, (_, code?: string, letter?: string) =>
    code
      ? String.fromCodePoint(Math.min(parseInt(code, 16), LAST_CODE_POINT))
      : (letter ?? ""),
  );

const _privateCss: Change = (css) => {
  const signed = _signedCss(css);
  if (!signed.includes("\\")) return signed;
  const plain = _withoutEscapes(signed);
  const signedPlain = _signedCss(plain);
  return signedPlain === plain ? signed : signedPlain;
};

const _read: Change = (value) =>
  value.includes("&")
    ? (load(`<i title="${value.replaceAll('"', "&quot;")}"></i>`)("i").attr(
        "title",
      ) ?? "")
    : value;

const _write: Change = (value) =>
  escapeAttribute(value).replace(DOUBLE_BRACE, "&#123;");

function _change(
  element: HTMLRewriterTypes.Element,
  name: string,
  change: Change,
): void {
  const value = element.getAttribute(name);
  if (!value) return;
  const before = _read(value);
  const after = change(before);
  if (after !== before) element.setAttribute(name, _write(after));
}

const _insideOf = (
  change: Change,
): HTMLRewriterTypes.HTMLRewriterElementContentHandlers => {
  let inside = "";
  return {
    text(chunk) {
      inside += chunk.text;
      if (!chunk.lastInTextNode) return void chunk.remove();
      chunk.replace(change(inside), { html: true });
      inside = "";
    },
  };
};

const _loadsOutside = (
  element: HTMLRewriterTypes.Element,
  name: string,
): boolean => {
  const value = _read(element.getAttribute(name) ?? "");
  return name === "srcdoc"
    ? value.includes("//")
    : _outside(value) !== undefined;
};

export const privatePictures = (html: string, folder: string): string => {
  if (!html.includes("<")) return html;
  return new HTMLRewriter()
    .on("*", {
      element(element) {
        const tag = element.tagName.toLowerCase();
        for (const name of PICTURE_ATTRIBUTES[tag] ?? [])
          _change(element, name, _signed);
        if (SET_TAGS.includes(tag)) _change(element, "srcset", _signedSet);
        for (const name of CSS_ATTRIBUTES) _change(element, name, _privateCss);
        _change(element, "background", _signed);
        if (OTHER_LOADS[tag]?.some((name) => _loadsOutside(element, name)))
          _tellOtherLoad(folder, tag);
      },
    })
    .on("style", _insideOf(_privateCss))
    .on(
      "noscript",
      _insideOf((inside) => privatePictures(inside, folder)),
    )
    .transform(html)
    .replace(UNFINISHED_TAG, "");
};
