import { logger } from "../utils/logger";

const _working = new Map<string, string>();
const _told = new Map<string, string>();

function _tell(file: string, saved: string, err: unknown): void {
  if (_told.get(file) === saved) return;
  _told.set(file, saved);
  const outcome = _working.get(file)
    ? "has a mistake in it, so the last working version stays"
    : "is left out";
  logger.warn("extensions", `${file} ${outcome}`, err);
}

export const orLastWorking = async (
  file: string,
  saved: string,
  read: () => string | Promise<string>,
): Promise<string> => {
  try {
    const text = await read();
    _working.set(file, text);
    return text;
  } catch (err) {
    _tell(file, saved, err);
    return _working.get(file) ?? "";
  }
};
