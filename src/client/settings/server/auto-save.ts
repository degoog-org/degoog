import { saveField, saveBatch } from "../../utils/settings/settings-api";
import {
  bindFieldSaveBtn,
  createFieldSaveBtn,
  markFieldDirty,
  placeFieldSaveBtn,
} from "../shared/field-save";
import { flashError, flashSuccess } from "../shared/flash-msg";
import { setIndexerNavVisible } from "../indexer/nav";
import { API_PLAYGROUND_TOGGLE, setApiPlaygroundVisible } from "../api-playground/visibility";
import { OVERSIZED_CLASS } from "../shared/oversized";
import { boolStr, el } from "./fields";
import { serializeScoreRows } from "./domain-score";
import { LOGOS_SAVED_EVENT } from "./logos";
import { PROXY_LIST_ID, onProxiesChanged, serializeProxyRows } from "./proxies/proxy-state";
import {
  REDIRECT_EDITOR_ID,
  hasRedirectProblems,
  isRedirectEditorLocked,
  markRedirectsSaved,
  needsRedirectMigration,
  onRedirectsChanged,
  serializeRedirectRows,
} from "./redirects/redirect-state";

const COMPAT_TOGGLES = ["searx-compat-enabled", "fourget-compat-enabled"];

const TOGGLE_KEYS = [
  "proxy-enabled",
  "proxy-store-enabled",
  "image-proxy-allow-local",
  "image-proxy-jpeg-xl",
  "block-client-leaks",
  "languages-enabled",
  "rate-limit-enabled",
  "rate-limit-suggest-enabled",
  "streaming-enabled",
  "streaming-auto-retry",
  "infinite-scroll-enabled",
  "domain-block-enabled",
  "domain-block-ui-enabled",
  "domain-replace-enabled",
  "domain-replace-ui-enabled",
  "domain-score-enabled",
  "domain-score-ui-enabled",
  "api-key-search-enabled",
  "api-key-suggest-enabled",
  "api-playground-enabled",
  "honeypot-enabled",
  "honeypot-css-check",
  "nojs-enabled",
  "nojs-css-check",
  "degoog-indexer-enabled",
  "searx-compat-enabled",
  "searx-api-enabled",
  "fourget-compat-enabled",
  "logos-enabled",
] as const;

const SELECT_IDS = ["engine-origin-display", "instance-language", "result-compression"] as const;

const RL_SEARCH_KEYS = [
  "rateLimitBurstWindow",
  "rateLimitBurstMax",
  "rateLimitLongWindow",
  "rateLimitLongMax",
] as const;

const RL_SUGGEST_KEYS = [
  "rateLimitSuggestBurstWindow",
  "rateLimitSuggestBurstMax",
  "rateLimitSuggestLongWindow",
  "rateLimitSuggestLongMax",
] as const;

const _toCamel = (s: string): string =>
  s.replace(/-([a-z])/g, (_, c: string) => c.toUpperCase());

const _syncVisibilityToggle = (id: string, checked: boolean): void => {
  if (id === "degoog-indexer-enabled") setIndexerNavVisible(checked);
  if (id === API_PLAYGROUND_TOGGLE) setApiPlaygroundVisible(checked);
};

export const bindToggleAutoSave = (getToken: () => string | null): void => {
  for (const id of TOGGLE_KEYS) {
    const input = document.getElementById(`settings-${id}`) as HTMLInputElement | null;
    if (!input) continue;
    const key = _toCamel(id);
    input.addEventListener("change", async () => {
      const prev = input.checked;
      try {
        const ok = await saveField(key, boolStr(id), getToken);
        if (!ok) {
          console.error("[auto-save] toggle save failed", { key });
          input.checked = !prev;
          _syncVisibilityToggle(id, input.checked);
          flashError(window.scopedT("core")("settings-page.server.save-failed-network"));
          return;
        }
        flashSuccess(window.scopedT("core")("settings-page.server.saved"));
        _syncVisibilityToggle(id, input.checked);
        if (COMPAT_TOGGLES.includes(id) || id === "degoog-indexer-enabled") {
          window.dispatchEvent(new Event("extensions-saved"));
        }
        if (id === "logos-enabled") window.dispatchEvent(new Event(LOGOS_SAVED_EVENT));
      } catch (err) {
        console.error("[auto-save] toggle save error", { key, err });
        input.checked = !prev;
        _syncVisibilityToggle(id, input.checked);
        flashError(window.scopedT("core")("settings-page.server.save-failed-network"));
      }
    });
  }
};

export const bindSelectAutoSave = (getToken: () => string | null): void => {
  for (const id of SELECT_IDS) {
    const select = document.getElementById(`settings-${id}`) as HTMLSelectElement | null;
    if (!select) continue;
    const key = _toCamel(id);
    let previous = select.value;
    select.addEventListener("change", async () => {
      const chosen = select.value;
      select.disabled = true;
      try {
        const ok = await saveField(key, chosen, getToken);
        if (!ok) {
          console.error("[auto-save] select save failed", { key });
          select.value = previous;
          flashError(window.scopedT("core")("settings-page.server.save-failed-network"));
          return;
        }
        previous = chosen;
        flashSuccess(window.scopedT("core")("settings-page.server.saved"));
      } catch (err) {
        console.error("[auto-save] select save error", { key, err });
        select.value = previous;
        flashError(window.scopedT("core")("settings-page.server.save-failed-network"));
      } finally {
        select.disabled = false;
      }
    });
  }
};

const _rlPayload = (
  keys: readonly string[],
): Record<string, string> => {
  const payload: Record<string, string> = {};
  for (const key of keys) {
    const domId = key.replace(/([A-Z])/g, (c) => `-${c.toLowerCase()}`);
    const input = el(domId);
    payload[key] = input?.value.trim() || input?.placeholder || "";
  }
  return payload;
};

function _bindGroupSave(
  groupId: string,
  keys: readonly string[],
  getToken: () => string | null,
): void {
  const group = document.getElementById(groupId);
  if (!group) return;
  const btn = createFieldSaveBtn();
  group.appendChild(btn);
  group.querySelectorAll<HTMLInputElement>('input[type="number"]').forEach((input) => {
    input.addEventListener("input", () => markFieldDirty(btn));
    input.addEventListener("keydown", (e) => {
      if (e.key === "Enter") { e.preventDefault(); btn.click(); }
    });
  });
  bindFieldSaveBtn(btn, () => saveBatch(_rlPayload(keys), getToken));
}

export const injectFieldSaveBtns = (getToken: () => string | null): void => {
  const fields = document.querySelectorAll<HTMLElement>("[data-save-key]");
  for (const field of fields) {
    const key = field.dataset.saveKey;
    if (!key) continue;
    if (field.classList.contains(OVERSIZED_CLASS)) continue;
    const btn = createFieldSaveBtn();
    placeFieldSaveBtn(field, btn);
    field.addEventListener("input", () => markFieldDirty(btn));
    if (field instanceof HTMLInputElement && field.type === "number") {
      field.addEventListener("keydown", (e) => {
        if (e.key === "Enter") { e.preventDefault(); btn.click(); }
      });
    }
    bindFieldSaveBtn(btn, () => saveField(key, (field as HTMLInputElement).value, getToken));
  }

  _bindGroupSave("settings-rate-limit-options", RL_SEARCH_KEYS, getToken);
  _bindGroupSave("settings-rate-limit-suggest-options", RL_SUGGEST_KEYS, getToken);

  const redirectEditor = document.getElementById(REDIRECT_EDITOR_ID);
  if (redirectEditor && !isRedirectEditorLocked()) {
    const btn = createFieldSaveBtn();
    placeFieldSaveBtn(redirectEditor, btn);
    btn.disabled = hasRedirectProblems();
    onRedirectsChanged(() => {
      markFieldDirty(btn);
      btn.disabled = hasRedirectProblems();
    });
    if (needsRedirectMigration()) markFieldDirty(btn);
    bindFieldSaveBtn(btn, async () => {
      const ok = await saveField("domainReplaceList", serializeRedirectRows(), getToken);
      if (ok) markRedirectsSaved();
      return ok;
    });
  }

  const proxyList = document.getElementById(PROXY_LIST_ID);
  if (proxyList) {
    const btn = createFieldSaveBtn();
    placeFieldSaveBtn(proxyList, btn);
    onProxiesChanged(() => markFieldDirty(btn));
    bindFieldSaveBtn(btn, () => saveField("proxyUrls", serializeProxyRows(), getToken));
  }

  const scoreSection = document.getElementById("settings-domain-score-rows");
  if (scoreSection) {
    const btn = createFieldSaveBtn();
    placeFieldSaveBtn(scoreSection, btn);
    const markDirty = (): void => markFieldDirty(btn);
    new MutationObserver(markDirty).observe(scoreSection, { childList: true, subtree: true });
    document.getElementById("settings-domain-score-add")?.addEventListener("click", markDirty);
    bindFieldSaveBtn(btn, () => saveField("domainScoreList", serializeScoreRows(), getToken));
  }
};
