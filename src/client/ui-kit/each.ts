type Visit = (el: HTMLElement) => void;

interface Watch {
  selector: string;
  visit: Visit;
  seen: WeakSet<Element>;
}

const _watches = new Set<Watch>();
let _observer: MutationObserver | null = null;

const _meet = (watch: Watch, el: Element): void => {
  if (watch.seen.has(el)) return;
  watch.seen.add(el);
  try {
    watch.visit(el as HTMLElement);
  } catch (err) {
    console.error(`[ui] handler for "${watch.selector}" failed`, err);
  }
};

function _search(watch: Watch, root: Element): void {
  if (root.matches(watch.selector)) _meet(watch, root);
  root.querySelectorAll(watch.selector).forEach((el) => _meet(watch, el));
}

function _start(): void {
  _observer ??= new MutationObserver((records) => {
    for (const { addedNodes } of records) {
      for (const node of addedNodes) {
        if (!(node instanceof Element)) continue;
        for (const watch of [..._watches]) _search(watch, node);
      }
    }
  });
  _observer.observe(document.documentElement, { childList: true, subtree: true });
}

export const each = (selector: string, visit: Visit): (() => void) => {
  const watch: Watch = { selector, visit, seen: new WeakSet() };
  _watches.add(watch);
  if (_watches.size === 1) _start();
  document.querySelectorAll(selector).forEach((el) => _meet(watch, el));
  return () => {
    _watches.delete(watch);
    if (_watches.size === 0) _observer?.disconnect();
  };
};
