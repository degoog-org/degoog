import { render } from "../../../shared/ui/tribute/dom";
import { LangError } from "./lang-error";
import { LangOption } from "./lang-option";
import { state } from "../../state";
import { performSearch } from "../search/actions/search-actions-perform";
import { foldCase } from "../search/fold-case";
import { getBase } from "../net/base-url";
import { isImageSearchType } from "../../../shared/search-types";
import { TOOLS_CLOSE_EVENT, TOOLS_PIN_EVENT } from "../../modules/filters/ids";

const t = window.scopedT("themes/degoog");

const TIME_ANY = "any";
const TIME_LABELS: Record<string, () => string> = {
  [TIME_ANY]: () => t("search-templates.tabs.any-time"),
  hour: () => t("search-templates.tabs.hour"),
  day: () => t("search-templates.tabs.day"),
  week: () => t("search-templates.tabs.week"),
  month: () => t("search-templates.tabs.month"),
  year: () => t("search-templates.tabs.year"),
  custom: () => "Custom",
};

const TOOLS_OPEN_KEY = "degoog-tools-open";

let _langDisplayNames: Intl.DisplayNames | null = null;

function _createDisplayNames(): Intl.DisplayNames {
  const locale = document.documentElement.lang;
  if (locale) {
    try {
      return new Intl.DisplayNames([locale, "en"], { type: "language" });
    } catch (err) {
      console.debug("[tools] unsupported page locale", err);
    }
  }
  return new Intl.DisplayNames(["en"], { type: "language" });
}

function getLangName(code: string): string {
  try {
    if (!_langDisplayNames) _langDisplayNames = _createDisplayNames();
    return _langDisplayNames.of(code) ?? code;
  } catch {
    return code;
  }
}

function isActive(): boolean {
  return state.currentTimeFilter !== TIME_ANY || !!state.currentLanguage;
}

function readOpenPref(): boolean {
  try {
    return localStorage.getItem(TOOLS_OPEN_KEY) === "true";
  } catch (err) {
    console.debug("[tools] open pref read failed", err);
    return false;
  }
}

function writeOpenPref(open: boolean): void {
  try {
    localStorage.setItem(TOOLS_OPEN_KEY, open ? "true" : "false");
  } catch (err) {
    console.debug("[tools] open pref write failed", err);
  }
}

export function initOptionsDropdown(): void {
  const toggle = document.getElementById("tools-toggle");
  const panel = document.getElementById("tools-panel");
  const submenuTime = document.getElementById("tools-submenu-time");
  const submenuLang = document.getElementById("tools-submenu-lang");
  const toolsBar = document.getElementById("tools-bar");
  if (!toggle || !panel || !toolsBar || !submenuTime || !submenuLang) return;

  const customDateWrap = document.getElementById("tools-custom-date");
  const dateFromInput = document.getElementById(
    "tools-date-from",
  ) as HTMLInputElement | null;
  const dateToInput = document.getElementById(
    "tools-date-to",
  ) as HTMLInputElement | null;
  const dateApplyBtn = document.getElementById("tools-date-apply");
  const langFilter = document.getElementById(
    "tools-lang-filter",
  ) as HTMLInputElement | null;
  const langList = document.getElementById("tools-lang-list");
  const timeValEl = document.getElementById("tools-time-val");
  const langValEl = document.getElementById("tools-lang-val");

  const tabsRow = document.getElementById("results-tabs");
  if (tabsRow && panel.parentElement !== tabsRow.parentElement) {
    tabsRow.after(panel);
  }

  let activeField: HTMLElement | null = null;

  function updateToggle(): void {
    toggle!.classList.toggle("active", isActive());
  }

  function updateValueLabels(): void {
    if (timeValEl) {
      timeValEl.textContent = (
        TIME_LABELS[state.currentTimeFilter] ?? TIME_LABELS[TIME_ANY]
      )();
      timeValEl.classList.toggle(
        "tools-field-value--set",
        state.currentTimeFilter !== TIME_ANY,
      );
    }
    if (langValEl) {
      langValEl.textContent = state.currentLanguage
        ? getLangName(state.currentLanguage)
        : t("search-templates.tabs.any");
      langValEl.classList.toggle(
        "tools-field-value--set",
        !!state.currentLanguage,
      );
    }
  }

  function closeField(): void {
    if (activeField) {
      activeField.style.display = "none";
      panel!
        .querySelector<HTMLElement>(
          `.tools-field-toggle[aria-controls="${activeField.id}"]`,
        )
        ?.setAttribute("aria-expanded", "false");
      activeField = null;
    }
  }

  function openField(menu: HTMLElement): void {
    if (activeField === menu) {
      closeField();
      return;
    }
    closeField();
    menu.style.display = "block";
    panel!
      .querySelector<HTMLElement>(
        `.tools-field-toggle[aria-controls="${menu.id}"]`,
      )
      ?.setAttribute("aria-expanded", "true");
    activeField = menu;
  }

  function setPanelOpen(open: boolean, persist = true): void {
    panel!.style.display = open ? "flex" : "none";
    toggle!.classList.toggle("is-open", open);
    toggle!.setAttribute("aria-expanded", open ? "true" : "false");
    if (!open) closeField();
    if (persist) writeOpenPref(open);
  }

  function pinPanel(pinned: boolean): void {
    toolsBar!.style.display = pinned ? "none" : "";
    setPanelOpen(pinned ? true : readOpenPref(), false);
  }

  function syncTimeOptions(): void {
    submenuTime!
      .querySelectorAll<HTMLElement>(".tools-option[data-time]")
      .forEach((o) => {
        o.classList.toggle(
          "active",
          o.dataset.time === state.currentTimeFilter,
        );
      });
    if (customDateWrap) {
      customDateWrap.style.display =
        state.currentTimeFilter === "custom" ? "flex" : "none";
    }
    updateValueLabels();
  }

  function syncLangOptions(filter = ""): void {
    if (!langList) return;
    const q = foldCase(filter);
    langList
      .querySelectorAll<HTMLElement>(".tools-lang-option")
      .forEach((el) => {
        const code = el.dataset.lang ?? "";
        const label = el.textContent ?? "";
        const match = !q || code.includes(q) || foldCase(label).includes(q);
        el.style.display = match ? "" : "none";
        el.classList.toggle("active", code === state.currentLanguage);
      });
    updateValueLabels();
  }

  async function loadLanguages(): Promise<void> {
    if (!langList) return;
    try {
      const res = await fetch(`${getBase()}/api/settings/languages`);
      const data = (await res.json()) as { languages: string[] };
      const codes = data.languages ?? [];

      const items = [
        { code: "", label: t("search-templates.tabs.any-language") },
        ...codes.map((c) => ({ code: c, label: getLangName(c) })),
      ];
      items.sort((a, b) => {
        if (!a.code) return -1;
        if (!b.code) return 1;
        return a.label.localeCompare(b.label);
      });

      render(
        <>
          {items.map(({ code, label }) => (
            <LangOption
              key={code}
              code={code}
              label={label}
              active={code === state.currentLanguage}
            />
          ))}
        </>,
        langList,
      );

      langList.addEventListener("click", (e) => {
        const opt = (e.target as HTMLElement).closest<HTMLElement>(
          ".tools-lang-option",
        );
        if (!opt) return;
        const clicked = opt.dataset.lang ?? "";
        // Re-clicking the selected language toggles it back off.
        const lang = clicked === state.currentLanguage ? "" : clicked;
        if (lang === state.currentLanguage) return;
        state.currentLanguage = lang;
        syncLangOptions(langFilter?.value ?? "");
        closeField();
        updateToggle();
        if (state.currentQuery)
          void performSearch(state.currentQuery, state.currentType);
      });
    } catch {
      if (langList) render(<LangError />, langList);
    }
  }

  setPanelOpen(readOpenPref());
  updateToggle();
  updateValueLabels();
  syncTimeOptions();
  void loadLanguages();

  toggle.addEventListener("click", () => {
    const open = panel.style.display === "none";
    setPanelOpen(open);
    if (isImageSearchType(state.currentType)) {
      void import("../../modules/filters/image-filters").then(
        ({ toggleImgSidebar }) => toggleImgSidebar(open),
      );
    }
  });

  window.addEventListener(TOOLS_PIN_EVENT, (e) => {
    pinPanel((e as CustomEvent<boolean>).detail === true);
  });

  window.addEventListener(TOOLS_CLOSE_EVENT, () => {
    setPanelOpen(false);
    if (isImageSearchType(state.currentType)) {
      void import("../../modules/filters/image-filters").then(
        ({ toggleImgSidebar }) => toggleImgSidebar(false),
      );
    }
  });

  document.addEventListener("click", (e) => {
    const target = e.target as Node;
    if (!panel.contains(target) && !toggle.contains(target)) {
      closeField();
    }
  });

  panel.addEventListener("click", (e) => {
    const fieldToggle = (e.target as HTMLElement).closest<HTMLElement>(
      ".tools-field-toggle",
    );
    if (!fieldToggle) return;
    const menu = fieldToggle.dataset.menu;
    if (menu === "time") openField(submenuTime);
    else if (menu === "lang") {
      openField(submenuLang);
      if (langFilter) setTimeout(() => langFilter.focus(), 50);
    }
  });

  submenuTime.addEventListener("click", (e) => {
    const opt = (e.target as HTMLElement).closest<HTMLElement>(
      ".tools-option[data-time]",
    );
    if (!opt) return;
    const clicked = opt.dataset.time;
    if (!clicked) return;
    // Re-clicking the selected range toggles it back off ("any").
    const value = clicked === state.currentTimeFilter ? TIME_ANY : clicked;
    if (value === state.currentTimeFilter) return;
    state.currentTimeFilter = value;
    syncTimeOptions();
    updateToggle();
    if (value !== "custom") {
      closeField();
      if (state.currentQuery)
        void performSearch(state.currentQuery, state.currentType);
    }
  });

  dateApplyBtn?.addEventListener("click", () => {
    state.customDateFrom = dateFromInput?.value ?? "";
    state.customDateTo = dateToInput?.value ?? "";
    closeField();
    if (state.currentQuery)
      void performSearch(state.currentQuery, state.currentType);
  });

  langFilter?.addEventListener("input", () =>
    syncLangOptions(langFilter.value),
  );
}
