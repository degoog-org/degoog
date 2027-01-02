import { foldCase } from "../../utils/search/fold-case";

const t = window.scopedT("core");

interface _Result {
  label: string;
  text: string;
  tab: string;
  el: HTMLElement;
}

const SEARCHABLE_PANEL = ".settings-tab-panel:not(#tab-store)";

const _inSearchablePanels = (selectors: string[]): string =>
  selectors.map((selector) => `${SEARCHABLE_PANEL} ${selector}`).join(", ");

const _buildIndex = (): _Result[] => {
  const results: _Result[] = [];

  document
    .querySelectorAll<HTMLElement>(SEARCHABLE_PANEL)
    .forEach((panel) => {
      const tab = panel.id.replace("tab-", "");

      panel.querySelectorAll<HTMLElement>(".settings-section").forEach((section) => {
        const label =
          section.querySelector(".settings-section-heading")?.textContent?.trim() ?? "";
        if (label) results.push({ label, text: foldCase(section.textContent ?? ""), tab, el: section });
      });

      panel.querySelectorAll<HTMLElement>(".ext-card").forEach((card) => {
        const label =
          card.querySelector(".ext-card-name")?.textContent?.trim() ?? "";
        if (label) results.push({ label, text: foldCase(card.textContent ?? ""), tab, el: card });
      });
    });

  return results;
};

const _getOrCreateNoResults = (main: HTMLElement): HTMLElement => {
  let el = document.getElementById("settings-search-no-results");
  if (!el) {
    el = document.createElement("p");
    el.id = "settings-search-no-results";
    el.className="ext-card settings-desc degoog-panel degoog-panel--ext-card";
    el.hidden = true;
    main.appendChild(el);
  }
  return el;
};

let _index: _Result[] | null = null;

const _apply = (): void => {
  const input = document.getElementById(
    "settings-global-search",
  ) as HTMLInputElement | null;
  const main = document.querySelector<HTMLElement>(".settings-page-main");
  if (!input || !main) return;

  const q = foldCase(input.value.trim());
  const noResults = _getOrCreateNoResults(main);

  if (!q) {
    main.classList.remove("settings-search-active", "settings-search-empty", "settings-search-has-save");
    noResults.hidden = true;
    document
      .querySelectorAll<HTMLElement>(
        _inSearchablePanels([".settings-section", ".ext-card", ".ext-group"]),
      )
      .forEach((el) => {
        el.style.display = "";
      });
    return;
  }

  main.classList.add("settings-search-active");

  document
    .querySelectorAll<HTMLElement>(
      _inSearchablePanels([
        ".settings-section",
        ".ext-card:not(#settings-search-no-results)",
      ]),
    )
    .forEach((el) => {
      el.style.display = "none";
    });

  _index ??= _buildIndex();
  const matches = _index.filter((r) => r.text.includes(q));
  matches.forEach((r) => {
    r.el.style.display = "";
  });

  const needsSave = matches.some((r) => r.tab === "server");
  main.classList.toggle("settings-search-has-save", needsSave);

  document
    .querySelectorAll<HTMLElement>(_inSearchablePanels([".ext-group"]))
    .forEach((group) => {
      const anyVisible = Array.from(
        group.querySelectorAll<HTMLElement>(".ext-card"),
      ).some((c) => c.style.display !== "none");
      group.style.display = anyVisible ? "" : "none";
    });

  if (matches.length === 0) {
    main.classList.add("settings-search-empty");
    noResults.textContent = t("settings-page.tab-search.no-results");
    noResults.hidden = false;
  } else {
    main.classList.remove("settings-search-empty");
    noResults.hidden = true;
  }
};

const _isSearching = (input: HTMLInputElement, main: HTMLElement): boolean =>
  !!input.value.trim() || main.classList.contains("settings-search-active");

export function initGlobalSearch(): void {
  const input = document.getElementById(
    "settings-global-search",
  ) as HTMLInputElement | null;
  const main = document.querySelector<HTMLElement>(".settings-page-main");
  if (!input || !main) return;

  input.addEventListener("input", _apply);

  const noResults = _getOrCreateNoResults(main);
  let pending = false;
  new MutationObserver((records) => {
    if (records.every((r) => noResults.contains(r.target))) return;
    _index = null;
    if (pending || !_isSearching(input, main)) return;
    pending = true;
    requestAnimationFrame(() => {
      pending = false;
      _apply();
    });
  }).observe(main, { childList: true, subtree: true });
}
