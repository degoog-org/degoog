import { eachEntry } from "./codec";
import { impact, pageWords, TOP_IMPACT, EVERY_PAGE, unpackedScore, type PageText } from "./page-words";
import { isUnspaced, RUN_END, splitWords } from "./split";
import type { FoundList, FreshList, WordStore, WordView } from "./types";

const READ_PER_WORD = 5_000;
const MOST_WORDS_TYPED = 32;
const MOST_WORDS_USED = 8;
const FIRST_READ = 100;
const MOST_READ = 400;
const DEEPEST_CANDIDATE = 1_000;
const LAST_RESORT = 4_000;
const RANKED = 100;
const MOST_TRIES = 3;
const ROUNDING = 1e-9;
const LONGER_FORMS = 3;
const MIN_PREFIX = 3;
const MIN_STEM = 4;
const ENDS_IN_DIGIT = /\p{N}$/u;
const OTHER_FORM_WEIGHT = 0.5;
const OTHER_FORM_CREDIT = 0.9;
const TITLE_BONUS = 0.45;
const HELD_BONUS = 0.1;
const RARE_SHARE = 0.02;
export const COMMON_SHARE = 0.002;

interface Form {
  word: string;
  weight: number;
  rarity: number;
}

interface Term {
  word: string;
  forms: Form[];
  rarity: number;
  docs: number;
}

interface Ranked {
  id: number;
  tier: number;
  score: number;
  held: number;
}

export interface MatchOptions {
  depth: number;
  minHeld: number;
}

const _chars = (word: string): string[] => [...word];

const _stretchable = (query: string): Set<string> => {
  const out = new Set<string>();
  for (const typed of query.split(/\s+/)) {
    const words = splitWords(typed, true).filter((w) => !isUnspaced(w));
    for (const word of words) if (_chars(word).length >= MIN_PREFIX) out.add(word);
    const last = words[words.length - 1];
    if (last && _chars(words.join("")).length >= MIN_PREFIX) out.add(last);
  }
  return out;
};

const _shorter = (word: string): string[] => {
  if (isUnspaced(word) || ENDS_IN_DIGIT.test(word)) return [];
  const chars = _chars(word);
  return [1, 2]
    .filter((cut) => chars.length - cut >= MIN_STEM)
    .map((cut) => chars.slice(0, chars.length - cut).join(""));
};

export const rarityOf = (docs: number, pages: number): number => {
  const known = Math.min(docs, pages);
  return Math.log(1 + (pages - known + 0.5) / (known + 0.5));
};

const _docsByWord = (found: FoundList[], fresh: FreshList[]): Map<string, number> => {
  const docs = new Map<string, number>();
  const add = (word: string, count: number): void => {
    docs.set(word, (docs.get(word) ?? 0) + count);
  };
  for (const hit of found) add(hit.word, hit.docs);
  for (const hit of fresh) add(hit.word, hit.pages.length);
  return docs;
};

const _bestLonger = (
  word: string,
  longer: { prefix: string; word: string; docs: number }[],
): string[] => {
  const docs = new Map<string, number>();
  for (const l of longer) {
    if (l.prefix === word && !l.word.endsWith(RUN_END)) docs.set(l.word, (docs.get(l.word) ?? 0) + l.docs);
  }
  return [...docs]
    .sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))
    .slice(0, LONGER_FORMS)
    .map(([w]) => w);
};

interface Collected {
  value: number;
  held: number;
  terms: number;
}

const _collect = (
  terms: Term[],
  found: FoundList[],
  fresh: FreshList[],
  docs: ReadonlyMap<string, number>,
): Map<number, Collected> => {
  const totals = new Map<number, Collected>();
  let unsure = 0;
  for (const term of terms) {
    const listed = term.forms.reduce((sum, form) => sum + (docs.get(form.word) ?? 0), 0);
    const isWhole = listed <= READ_PER_WORD;
    if (!isWhole) unsure += term.rarity;
    const best = new Map<number, number>();
    let left = READ_PER_WORD;
    for (const form of term.forms) {
      if (left <= 0) break;
      const scale = form.weight * form.rarity;
      const keep = (page: number, score: number): void => {
        const value = scale * unpackedScore(score);
        if (value > (best.get(page) ?? 0)) best.set(page, value);
      };
      let read = 0;
      for (const hit of found) {
        if (hit.word === form.word && hit.list) read += eachEntry(hit.list, left, keep);
      }
      for (const hit of fresh) {
        if (hit.word !== form.word) continue;
        hit.pages.forEach((page, i) => keep(page, hit.scores[i]));
        read += hit.pages.length;
      }
      left -= read;
    }
    for (const [page, value] of best) {
      const total = totals.get(page);
      const held = isWhole ? term.rarity : 0;
      if (total) {
        total.value += value;
        total.held += held;
        total.terms++;
      } else totals.set(page, { value, held, terms: 1 });
    }
  }
  for (const total of totals.values()) total.held += unsure;
  return totals;
};

interface RankContext {
  terms: Term[];
  typed: Set<string>;
  pages: number;
  typicalLength: number;
  rarityOfTitleWord: (word: string) => number;
}

const _rankPage = (page: PageText, ctx: RankContext): Ranked => {
  const { counts, title, length } = pageWords(page);
  const sum = ctx.terms.reduce((total, t) => total + t.rarity, 0) || 1;
  let text = 0;
  let held = 0;
  let titled = 0;
  const inTitle = new Set<string>();
  const holds = new Set<Term>();
  for (const term of ctx.terms) {
    let best = 0;
    let credit = 0;
    let titleCredit = 0;
    for (const form of term.forms) {
      const count = counts.get(form.word);
      if (!count) continue;
      const own = form.weight === 1 ? 1 : OTHER_FORM_CREDIT;
      best = Math.max(best, form.weight * form.rarity * impact(count, length, ctx.typicalLength));
      credit = Math.max(credit, own);
      if (!title.has(form.word)) continue;
      inTitle.add(form.word);
      titleCredit = Math.max(titleCredit, own);
    }
    text += best;
    titled += titleCredit * term.rarity;
    if (credit === 0) continue;
    held += term.rarity;
    holds.add(term);
  }
  let titleTotal = 0;
  let titleHit = 0;
  let titleWords = 0;
  let same = 0;
  for (const word of title) {
    if (word.endsWith(RUN_END)) continue;
    titleWords++;
    if (ctx.typed.has(word)) same++;
    const rarity = ctx.rarityOfTitleWord(word);
    titleTotal += rarity;
    if (inTitle.has(word)) titleHit += rarity;
  }
  const rare = ctx.terms.filter((t) => t.docs < RARE_SHARE * ctx.pages);
  const holdsRare = rare.length > 0 && rare.every((t) => holds.has(t));
  const isTitle = titleWords === ctx.typed.size && same === titleWords;
  const titleFit = titled && titleTotal ? (titled / sum) * (titleHit / titleTotal) : 0;
  return {
    id: page.id,
    tier: isTitle ? 2 : holdsRare ? 1 : 0,
    held: held / sum,
    score: text / (sum * TOP_IMPACT) + TITLE_BONUS * titleFit + HELD_BONUS * (held / sum),
  };
};

const _titleRarity = (
  view: WordView,
  docs: ReadonlyMap<string, number>,
  pages: number,
): ((word: string) => number) => {
  const rarest = rarityOf(COMMON_SHARE * pages, pages);
  return (word) => {
    let seen = docs.get(word) ?? 0;
    if (seen === 0) for (const s of view.segments) seen += s.common.get(word) ?? 0;
    return seen === 0 ? rarest : Math.min(rarityOf(seen, pages), rarest);
  };
};

const _matchIn = async (
  view: WordView,
  store: WordStore,
  query: string,
  { depth, minHeld }: MatchOptions,
): Promise<number[]> => {
  const typed = [...new Set(splitWords(query, true))].slice(0, MOST_WORDS_TYPED);
  if (typed.length === 0) return [];

  const stretchable = _stretchable(query);
  const shorter = new Map(typed.map((w) => [w, _shorter(w)]));
  const asked = [...new Set([EVERY_PAGE, ...typed, ...[...shorter.values()].flat()])];
  const [first, firstFresh] = await Promise.all([
    store.lookup(view, asked, typed.filter((w) => stretchable.has(w))),
    store.fresh(asked, READ_PER_WORD),
  ]);
  const docs = _docsByWord(first.lists, firstFresh);
  const pages = docs.get(EVERY_PAGE) ?? 0;
  if (pages === 0) return [];

  const longer = new Map(typed.map((w) => [w, _bestLonger(w, first.longer)]));
  const missing = [...new Set([...longer.values()].flat())].filter((w) => !docs.has(w));
  const unread = first.lists.filter((l) => !l.list).map((l) => l.word);
  const wanted = [...new Set([...missing, ...unread])];
  const [second, secondFresh] = wanted.length
    ? await Promise.all([store.lists(view, wanted), store.fresh(missing, READ_PER_WORD)])
    : [[], []];
  const found = [...first.lists.filter((l) => l.list), ...second];
  const fresh = [...firstFresh, ...secondFresh];
  for (const [word, count] of _docsByWord(
    second.filter((l) => !docs.has(l.word)),
    secondFresh,
  )) docs.set(word, count);

  const every = typed.map((word): Term => {
    const own = docs.get(word) ?? 0;
    const ownRarity = own > 0 ? rarityOf(own, pages) : 0;
    const others = [...(shorter.get(word) ?? []), ...(longer.get(word) ?? [])].filter(
      (w) => w !== word && docs.has(w),
    );
    const forms: Form[] = own > 0 ? [{ word, weight: 1, rarity: ownRarity }] : [];
    for (const other of others) {
      const rarity = rarityOf(docs.get(other)!, pages);
      forms.push({
        word: other,
        weight: OTHER_FORM_WEIGHT,
        rarity: own > 0 ? Math.min(ownRarity, rarity) : rarity,
      });
    }
    const rarity = own > 0 ? ownRarity : Math.max(0, ...forms.map((f) => f.rarity));
    return { word, forms, docs: own, rarity: rarity || rarityOf(0, pages) };
  });
  const rarest = [...every].sort((a, b) => b.rarity - a.rarity);
  const terms = [
    ...rarest.filter((t) => t.forms.length > 0).slice(0, MOST_WORDS_USED),
    ...rarest.filter((t) => t.forms.length === 0).slice(0, MOST_WORDS_USED),
  ];

  const totals = _collect(terms, found, fresh, docs);
  const leastHeld = minHeld * terms.reduce((sum, t) => sum + t.rarity, 0) - ROUNDING;
  const hopeful = [...totals].filter(([, total]) => total.held >= leastHeld);
  const byValue = hopeful
    .sort((a, b) => b[1].value - a[1].value || b[0] - a[0])
    .slice(0, DEEPEST_CANDIDATE)
    .map(([page]) => page);
  const holdingMost = (): number[] =>
    hopeful
      .slice(DEEPEST_CANDIDATE)
      .sort((a, b) => b[1].terms - a[1].terms || b[1].value - a[1].value || b[0] - a[0])
      .slice(0, LAST_RESORT)
      .map(([page]) => page);
  if (byValue.length === 0) return [];

  const ctx: RankContext = {
    terms,
    typed: new Set(typed),
    pages,
    typicalLength: view.typicalLength,
    rarityOfTitleWord: _titleRarity(view, docs, pages),
  };
  const enough = Math.max(RANKED, depth);
  const rankFrom = async (best: number[]): Promise<{ ranked: Ranked[]; place: Map<number, number> }> => {
    const place = new Map(best.map((page, i) => [page, i]));
    const ranked: Ranked[] = [];
    let size = Math.max(FIRST_READ, depth);
    for (let at = 0; at < best.length && ranked.length < enough; ) {
      const read = await store.pages(best.slice(at, at + size));
      ranked.push(
        ...read
          .map((page) => _rankPage(page, ctx))
          .filter((r) => r.held >= minHeld)
          .sort((a, b) => place.get(a.id)! - place.get(b.id)!),
      );
      at += size;
      size = Math.max(size, Math.min(MOST_READ, size * 2));
    }
    return { ranked, place };
  };
  let { ranked, place } = await rankFrom(byValue);
  if (ranked.length === 0 && hopeful.length > byValue.length) {
    ({ ranked, place } = await rankFrom(holdingMost()));
  }
  const head = ranked
    .slice(0, RANKED)
    .sort((a, b) => b.tier - a.tier || b.score - a.score || place.get(a.id)! - place.get(b.id)!);
  return [...head, ...ranked.slice(RANKED)].slice(0, depth).map((r) => r.id);
};

const _segmentsOf = (view: WordView): string => view.segments.map((s) => s.id).sort().join();

export const matchWords = async (
  store: WordStore,
  query: string,
  options: MatchOptions,
): Promise<number[] | null> => {
  let view = await store.view();
  for (let tries = 1; view; tries++) {
    const pages = await _matchIn(view, store, query, options);
    const now = await store.view();
    if (!now || tries === MOST_TRIES || _segmentsOf(now) === _segmentsOf(view)) return pages;
    view = now;
  }
  return null;
};
