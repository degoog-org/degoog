import { each } from "./each";

export type Target = string | HTMLElement | null | undefined;

export const onTarget = (target: Target, visit: (el: HTMLElement) => void): void => {
  if (typeof target === "string") each(target, visit);
  else if (target) visit(target);
};
