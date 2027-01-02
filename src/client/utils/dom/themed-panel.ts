import { hasTemplate, renderTemplate } from "./template";

export const PanelTemplate = {
  Engines: "degoog-engine-performance",
  Related: "degoog-related-searches",
  ImageFilters: "degoog-image-filters",
} as const;

export const fillFromTheme = (
  host: HTMLElement,
  templateId: string,
  context: Record<string, unknown>,
): boolean => {
  const html = renderTemplate(templateId, context);
  if (html === null) return false;
  host.innerHTML = html;
  return true;
};

export const themedPanel = (
  templateId: string,
  context: Record<string, unknown>,
  className: string,
): HTMLElement | null => {
  if (!hasTemplate(templateId)) return null;
  const holder = document.createElement("div");
  fillFromTheme(holder, templateId, context);
  const panel = holder.firstElementChild as HTMLElement | null;
  panel?.classList.add(className);
  return panel;
};
