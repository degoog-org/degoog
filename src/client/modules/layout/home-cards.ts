import {
  HOME_CARDS_ATTR,
  HOME_CARDS_MEMORY_KEY,
  HomeCardsState,
} from "../../../shared/home-cards";

const CARDS_WAIT_MS = 2500;
const OWN_PARTS = "#home-logo, #home-search, [data-theme-part]";

function _remember(state: string): void {
  try {
    localStorage.setItem(HOME_CARDS_MEMORY_KEY, state);
  } catch (err) {
    console.debug("[home-cards] could not remember the last state", err);
  }
}

export function initHomeCards(): void {
  const main = document.getElementById("main-home");
  if (!main) return;
  const root = document.documentElement;
  let waiting = root.getAttribute(HOME_CARDS_ATTR) === HomeCardsState.Expected;

  const sync = (): void => {
    const shown = Array.from(main.children).some(
      (child) => !child.matches(OWN_PARTS) && (child as HTMLElement).offsetHeight > 0,
    );
    if (shown) {
      waiting = false;
      root.setAttribute(HOME_CARDS_ATTR, HomeCardsState.Shown);
      _remember(HomeCardsState.Shown);
      return;
    }
    if (waiting) return;
    root.removeAttribute(HOME_CARDS_ATTR);
    _remember(HomeCardsState.None);
  };

  const sizes = new ResizeObserver(sync);
  const follow = (): void => {
    Array.from(main.children).forEach((child) => sizes.observe(child));
    sync();
  };
  new MutationObserver(follow).observe(main, { childList: true });
  follow();
  if (!waiting) return;
  setTimeout(() => {
    waiting = false;
    sync();
  }, CARDS_WAIT_MS);
}
