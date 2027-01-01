import { isRecord } from "../../../shared/utils/is-record";
import type { FindText, Translate } from "../../types/extension";
import { bootCircuitFromPath, queryMatrix } from "../../utils/extension-support/translation-circuit";
import { isLoadingToolkit } from "../folder-loader";

const OWN_BLOCK = /^(?:interceptor-(.+)|(.+)-(?:command|slot|tab))$/;

const _words = new Map<string, Translate>();

const _isOwn = (name: string, folder: string, id?: string): boolean => {
  if (name === id) return true;
  const [, interceptor, part] = name.match(OWN_BLOCK) ?? [];
  const owner = interceptor ?? part;
  return owner !== undefined && (folder === owner || folder.endsWith(`-${owner}`));
};

const _findIn =
  (folder: string, id?: string): FindText =>
  (bank, keys) => {
    const isOwn = (name: string): boolean => _isOwn(name, folder, id);
    const short = isOwn(keys[0]) ? keys.slice(1) : keys;
    const blocks = isRecord(bank) ? Object.keys(bank).filter(isOwn) : [];
    return [keys, short, ...blocks.map((block) => [block, ...short])]
      .map((path) => queryMatrix(bank, path))
      .find((text) => text !== undefined && typeof text !== "object");
  };

export const openWords = async (dir: string, folder: string, id?: string): Promise<Translate> => {
  const t = await bootCircuitFromPath(dir, undefined, _findIn(folder, id));
  _words.set(dir, t);
  return t;
};

export const loadWords = async (dir: string): Promise<Translate> =>
  (isLoadingToolkit() && _words.get(dir)) || bootCircuitFromPath(dir);
