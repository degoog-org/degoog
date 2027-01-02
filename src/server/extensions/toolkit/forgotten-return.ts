import { logger } from "../../utils/logger";

const _told = new Set<string>();

export function tellForgottenReturn(
  value: unknown,
  folder: string,
  what: string,
): void {
  const place = `${folder}: ${what}`;
  if (value !== undefined || _told.has(place)) return;
  _told.add(place);
  logger.warn(
    "extensions",
    `${place} gave back nothing. Is there a return missing? To show nothing on purpose, return null`,
  );
}
