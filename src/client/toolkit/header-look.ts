import { COG_LOOK_ATTR, HEADER_TOOLS, cogLook } from "../../shared/header-look";

const PART_IN_HEADER = `.${HEADER_TOOLS} > [data-ext] > *`;

export const dressLikeCog = (part: Element): void => {
  if (!part.matches(PART_IN_HEADER)) return;
  const look = cogLook(
    part.closest(`[${COG_LOOK_ATTR}]`)?.getAttribute(COG_LOOK_ATTR) ?? null,
  );
  for (const child of part.children) {
    if (child.classList.contains("degoog-icon-btn"))
      child.classList.add(...look);
  }
};
