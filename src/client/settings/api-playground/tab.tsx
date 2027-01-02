import type { ApiCatalogue, ApiOperation } from "../../../shared/api-doc";
import { Desc } from "../../../shared/ui/components/forms/desc";
import { LoadingDots } from "../../../shared/ui/components/feedback/loading-dots";
import { clear, render } from "../../../shared/ui/tribute/dom";
import { confirmModal } from "../../modules/modals/confirm-modal/confirm";
import { copyTextToClipboard } from "../../utils/dom/clipboard";
import { getBase } from "../../utils/net/base-url";
import { foldCase } from "../../utils/search/fold-case";
import { initSectionAccordions } from "../server/accordions";
import { flashError, flashSuccess } from "../shared/flash-msg";
import { fetchApiKey, fetchCatalogue } from "./catalogue";
import { draftOf } from "./draft";
import { groupDomId, type PlaygroundGroup } from "./group-section";
import { groupsOf } from "./groups";
import { listenForKonami } from "./konami";
import { OperationForm } from "./operation-form";
import { PLAYGROUND_IDS, PlaygroundShell } from "./playground-shell";
import { curlOf, prepareRequest, type PlaygroundAuth } from "./request";
import { releaseResponses, showFailure, showResponse } from "./response";
import { SendLabel } from "./send-label";
import { API_PLAYGROUND_VISIBILITY_EVENT } from "./visibility";

const t = window.scopedT("core");

const API_TAB = "api";
const ALL_SOURCES = "all";

interface PlaygroundState {
  catalogue: ApiCatalogue | null;
  groups: PlaygroundGroup[];
  apiKey: string | null;
  eggsUnlocked: boolean;
  inFlight: Map<string, AbortController>;
}

const _isTabActive = (): boolean =>
  document.getElementById(`tab-${API_TAB}`)?.classList.contains("active") === true;

const _checked = (id: string): boolean =>
  (document.getElementById(id) as HTMLInputElement | null)?.checked === true;

const _matches = (op: ApiOperation, needle: string, source: string, eggs: boolean): boolean =>
  (eggs || !op.easterEgg) &&
  (source === ALL_SOURCES || op.source === source) &&
  (!needle ||
    [op.method, op.path, op.summary ?? "", op.sourceId ?? ""].some((field) =>
      foldCase(field).includes(needle),
    ));

function _applyFilters(state: PlaygroundState): void {
  const needle = foldCase(
    (document.getElementById(PLAYGROUND_IDS.filter) as HTMLInputElement | null)?.value.trim() ?? "",
  );
  const source = (document.getElementById(PLAYGROUND_IDS.source) as HTMLSelectElement | null)?.value ?? ALL_SOURCES;
  let shown = 0;
  for (const group of state.groups) {
    const section = document.getElementById(groupDomId(group.key));
    if (!section) continue;
    let visible = 0;
    for (const op of group.operations) {
      const card = section.querySelector<HTMLElement>(`[data-api-op="${op.id}"]`);
      const match = _matches(op, needle, source, state.eggsUnlocked);
      if (card) card.hidden = !match;
      if (match) visible++;
    }
    section.hidden = visible === 0;
    shown += visible;
  }
  const empty = document.getElementById(PLAYGROUND_IDS.empty);
  if (empty) empty.hidden = shown > 0;
}

const _authOf = (state: PlaygroundState, getToken: () => string | null): PlaygroundAuth => {
  const paesantTest = _checked(PLAYGROUND_IDS.paesantTest);
  return {
    paesantTest,
    token: paesantTest ? null : getToken(),
    apiKey: _checked(PLAYGROUND_IDS.apiKey) ? state.apiKey : null,
  };
};

const _operationOf = (state: PlaygroundState, card: HTMLElement): ApiOperation | undefined =>
  state.catalogue?.operations.find((op) => op.id === card.dataset.apiOp);

function _toggleCard(state: PlaygroundState, card: HTMLElement, toggle: HTMLElement): void {
  const body = card.querySelector<HTMLElement>("[data-api-op-body]");
  const op = _operationOf(state, card);
  if (!body || !op) return;
  if (!body.childElementCount) render(<OperationForm op={op} />, body);
  body.hidden = !body.hidden;
  card.classList.toggle("open", !body.hidden);
  toggle.setAttribute("aria-expanded", body.hidden ? "false" : "true");
}

function _setSending(button: HTMLElement, sending: boolean): void {
  render(<SendLabel sending={sending} />, button);
}

async function _send(
  state: PlaygroundState,
  card: HTMLElement,
  button: HTMLElement,
  getToken: () => string | null,
): Promise<void> {
  const op = _operationOf(state, card);
  const target = card.querySelector<HTMLElement>("[data-api-response]");
  if (!op || !target) return;
  const running = state.inFlight.get(op.id);
  if (running) {
    running.abort();
    return;
  }
  if (
    op.destructive &&
    !(await confirmModal({
      title: t("api-playground.ui.destructive-title"),
      message: t("api-playground.ui.destructive-confirm", { method: op.method, path: op.path }),
      confirmLabel: t("api-playground.ui.send"),
      danger: true,
    }))
  ) {
    return;
  }
  const controller = new AbortController();
  state.inFlight.set(op.id, controller);
  _setSending(button, true);
  const startedAt = performance.now();
  try {
    const request = prepareRequest(getBase(), op, draftOf(card), _authOf(state, getToken), controller.signal);
    await showResponse(await fetch(request.url, request.init), op, target, startedAt);
  } catch (err) {
    showFailure(target, err);
  } finally {
    state.inFlight.delete(op.id);
    _setSending(button, false);
  }
}

async function _copyCurl(state: PlaygroundState, card: HTMLElement, getToken: () => string | null): Promise<void> {
  const op = _operationOf(state, card);
  if (!op) return;
  const request = prepareRequest(getBase(), op, draftOf(card), _authOf(state, getToken), new AbortController().signal);
  const copied = await copyTextToClipboard(curlOf(request));
  if (copied) flashSuccess(t("api-playground.ui.curl-copied"));
  else flashError(t("api-playground.ui.curl-copy-failed"));
}

function _wire(container: HTMLElement, state: PlaygroundState, getToken: () => string | null): void {
  initSectionAccordions(container);
  container.addEventListener("click", (event) => {
    const target = event.target as HTMLElement;
    const card = target.closest<HTMLElement>("[data-api-op]");
    if (!card) return;
    const toggle = target.closest<HTMLElement>("[data-api-toggle]");
    if (toggle) return _toggleCard(state, card, toggle);
    const send = target.closest<HTMLElement>("[data-api-send]");
    if (send) return void _send(state, card, send, getToken);
    if (target.closest("[data-api-curl]")) void _copyCurl(state, card, getToken);
  });
  container.addEventListener("input", (event) => {
    if ((event.target as HTMLElement).id === PLAYGROUND_IDS.filter) _applyFilters(state);
  });
  container.addEventListener("change", (event) => {
    if ((event.target as HTMLElement).id === PLAYGROUND_IDS.source) _applyFilters(state);
  });
}

function _abortAll(state: PlaygroundState): void {
  state.inFlight.forEach((controller) => controller.abort());
}

export function initApiPlaygroundTab(container: HTMLElement, getToken: () => string | null): void {
  const state: PlaygroundState = {
    catalogue: null,
    groups: [],
    apiKey: null,
    eggsUnlocked: false,
    inFlight: new Map(),
  };
  let loading: Promise<void> | null = null;
  let generation = 0;
  let wired = false;

  const load = async (current: number): Promise<void> => {
    render(<LoadingDots />, container);
    const [result, apiKey] = await Promise.all([fetchCatalogue(getToken), fetchApiKey(getToken)]);
    if (current !== generation) return;
    if ("error" in result) {
      loading = null;
      render(<Desc text={t(`api-playground.ui.load-${result.error}`)} />, container);
      return;
    }
    state.catalogue = result.catalogue;
    state.groups = groupsOf(result.catalogue.operations);
    state.apiKey = apiKey;
    render(<PlaygroundShell groups={state.groups} version={result.catalogue.version} />, container);
    if (!wired) _wire(container, state, getToken);
    wired = true;
    _applyFilters(state);
    const keyRow = document.getElementById(PLAYGROUND_IDS.apiKeyRow);
    if (keyRow) keyRow.hidden = !state.apiKey;
  };

  function loadOnce(): void {
    loading ??= load(generation);
  }

  window.addEventListener("settings-tab-changed", (event) => {
    if ((event as CustomEvent<string>).detail === API_TAB) loadOnce();
  });
  window.addEventListener(API_PLAYGROUND_VISIBILITY_EVENT, (event) => {
    if ((event as CustomEvent<boolean>).detail) {
      if (_isTabActive()) loadOnce();
      return;
    }
    generation++;
    loading = null;
    _abortAll(state);
    releaseResponses(container);
    clear(container);
    if (_isTabActive()) render(<Desc text={t("api-playground.ui.load-disabled")} />, container);
  });
  listenForKonami(_isTabActive, () => {
    if (state.eggsUnlocked) return;
    state.eggsUnlocked = true;
    _applyFilters(state);
    flashSuccess(t("api-playground.ui.eggs-unlocked"));
  });
  if (_isTabActive()) loadOnce();
}
