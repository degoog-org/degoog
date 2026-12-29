import { getAdapter } from "../db/factory";
import { logger } from "../../utils/logger";
import { getIndexerConfig } from "./load";

export interface Compression {
  isCompressed: boolean;
  isKeptByOthers: boolean;
}

export const getCompression = async (): Promise<Compression> => {
  const { isCompressed: isWanted } = await getIndexerConfig();
  try {
    const isCompressed = await getAdapter().agreeOnCompression(isWanted);
    return { isCompressed, isKeptByOthers: isCompressed && !isWanted };
  } catch (err) {
    logger.warn("indexer", "could not check if another degoog keeps this index compressed", err);
    return { isCompressed: isWanted, isKeptByOthers: false };
  }
};
