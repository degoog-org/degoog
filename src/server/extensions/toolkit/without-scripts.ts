import { COPY_ATTR } from "../../../shared/ui/components/primitives/copy-attribute";
import {
  CLEAR_ATTR,
  NUMBER_ATTR,
  RANGE_ATTR,
} from "../../../shared/ui/components/primitives/field-attributes";
import { sanitizeTemplate } from "../../nojs/dom";

const _typeTheNumber = (range: HTMLRewriterTypes.Element): void => {
  range.setAttribute("type", "number");
  range.setAttribute("class", "degoog-input");
  range.removeAttribute("style");
};

const _openNoscript = (html: string): string =>
  new HTMLRewriter()
    .on("noscript", {
      element: (element) => void element.removeAndKeepContent(),
    })
    .on(`[${COPY_ATTR}], [${CLEAR_ATTR}], [${NUMBER_ATTR}]`, {
      element: (element) => void element.remove(),
    })
    .on(`[${RANGE_ATTR}]`, { element: _typeTheNumber })
    .transform(html);

export const withoutScripts = (html: string): Promise<string> =>
  sanitizeTemplate(_openNoscript(html));
