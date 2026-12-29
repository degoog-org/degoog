import { onTarget, type Target } from "./targets";

const NO_ROOM_ATTR = "data-hint-hidden";
let _pen: CanvasRenderingContext2D | null = null;

export const textFits = (
  field: HTMLElement,
  text: string,
  styleOf: "" | "::placeholder" = "",
): boolean => {
  _pen ??= document.createElement("canvas").getContext("2d");
  if (!_pen) return true;
  const { paddingLeft, paddingRight } = getComputedStyle(field);
  const look = getComputedStyle(field, styleOf || undefined);
  _pen.font = look.font;
  _pen.letterSpacing = look.letterSpacing === "normal" ? "0px" : look.letterSpacing;
  const room = field.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
  return _pen.measureText(text).width <= room;
};

export const pickHint = (
  hints: string[],
  fits: (hint: string) => boolean,
): string | null => hints.find((hint) => hint && fits(hint)) ?? null;

export interface FitPlaceholderOptions {
  shorter?: string[];
  when?: (input: HTMLInputElement) => boolean;
}

function _attach(input: HTMLInputElement, options: FitPlaceholderOptions): void {
  const { shorter = [], when } = options;
  let full = input.placeholder;
  let shown = full;

  const fit = (): void => {
    if (input.placeholder !== shown) full = input.placeholder;
    if (!input.clientWidth) return;
    if (when && !when(input)) {
      input.removeAttribute(NO_ROOM_ATTR);
      shown = full;
      if (input.placeholder !== shown) input.placeholder = shown;
      return;
    }
    const picked = pickHint([full, ...shorter], (hint) => textFits(input, hint, "::placeholder"));
    input.toggleAttribute(NO_ROOM_ATTR, !!full && picked === null);
    shown = full ? (picked ?? full) : "";
    if (input.placeholder !== shown) input.placeholder = shown;
  };

  new MutationObserver(fit).observe(input, { attributeFilter: ["placeholder"] });
  new ResizeObserver(fit).observe(input);
  document.fonts.addEventListener("loadingdone", fit);
  fit();
}

const _attached = new WeakSet<HTMLElement>();

export const fitPlaceholder = (target: Target, options: FitPlaceholderOptions = {}): void =>
  onTarget(target, (input) => {
    if (!(input instanceof HTMLInputElement) || _attached.has(input)) return;
    _attached.add(input);
    _attach(input, options);
  });
