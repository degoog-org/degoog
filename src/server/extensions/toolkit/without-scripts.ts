import { COPY_ATTR } from "../../../shared/ui/components/primitives/copy-attribute";
import { sanitizeTemplate } from "../../nojs/dom";

const _openNoscript = (html: string): string =>
  new HTMLRewriter()
    .on("noscript", { element: (element) => void element.removeAndKeepContent() })
    .on(`[${COPY_ATTR}]`, { element: (element) => void element.remove() })
    .transform(html);

export const withoutScripts = (html: string): Promise<string> => sanitizeTemplate(_openNoscript(html));
