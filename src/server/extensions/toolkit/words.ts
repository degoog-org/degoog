import { isOwnBlock } from "../../../shared/own-words";
import { isRecord } from "../../../shared/utils/is-record";
import type {
  FindText,
  Translate,
  TranslationRecord,
} from "../../types/extension";
import {
  bootCircuitFromPath,
  fuseMatrices,
  queryMatrix,
} from "../../utils/extension-support/translation-circuit";
import { isLoadingToolkit } from "../folder-loader";

const _words = new Map<string, Translate>();

const _isOwn = (name: string, folder: string, id?: string): boolean =>
  name === id || isOwnBlock(name, folder);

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

const _lift = (bank: unknown, folder: string, id?: string): unknown => {
  if (!isRecord(bank)) return bank;
  const blocks = Object.keys(bank)
    .filter((name) => _isOwn(name, folder, id))
    .map((name) => bank[name]);
  return [...blocks.filter(isRecord), bank].reduce(fuseMatrices, {});
};

const _withShortNames = (
  banks: TranslationRecord,
  folder: string,
  id?: string,
): TranslationRecord =>
  Object.fromEntries(
    Object.entries(banks).map(([lang, bank]) => [
      lang,
      _lift(bank, folder, id),
    ]),
  ) as TranslationRecord;

export const openWords = async (
  dir: string,
  folder: string,
  id?: string,
): Promise<Translate> => {
  const t = await bootCircuitFromPath(dir, undefined, _findIn(folder, id));
  t.translations = _withShortNames(t.translations, folder, id);
  _words.set(dir, t);
  return t;
};

export const loadWords = async (dir: string): Promise<Translate> =>
  (isLoadingToolkit() && _words.get(dir)) || bootCircuitFromPath(dir);
