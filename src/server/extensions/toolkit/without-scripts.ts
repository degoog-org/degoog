import { sanitizeTemplate } from "../../nojs/dom";

const _openNoscript = (html: string): string =>
  new HTMLRewriter()
    .on("noscript", { element: (element) => void element.removeAndKeepContent() })
    .transform(html);

export const withoutScripts = (html: string): Promise<string> => sanitizeTemplate(_openNoscript(html));
