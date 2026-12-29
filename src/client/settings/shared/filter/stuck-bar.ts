const WRAP_SELECTOR = ".filter-bar-wrap";
const STUCK_CLASS = "filter-bar-wrap--stuck";

const _mark = (entries: IntersectionObserverEntry[]): void => {
  for (const { target, isIntersecting, boundingClientRect } of entries)
    target.classList.toggle(STUCK_CLASS, isIntersecting && boundingClientRect.top < 1);
};

let observer: IntersectionObserver | null = null;

export const watchStuckBar = (tabsId: string): void => {
  const wrap = document.getElementById(tabsId)?.closest(WRAP_SELECTOR);
  if (!wrap) return;
  observer ??= new IntersectionObserver(_mark, {
    root: document,
    rootMargin: "-1px 0px 100000px",
    threshold: [0, 1],
  });
  observer.observe(wrap);
};
