import { EngineOriginSlot } from "./engine-origin-slot";
import {
  buildOriginLookup,
  DEFAULT_ENGINE_ORIGIN_DISPLAY,
  emptyOriginLookup,
  EngineOriginDisplay,
  findOrigin,
  isOriginDisplay,
  type EngineOrigin,
  type OriginLookup,
} from "../../../../shared/engines/engine-origins";
import { ENGINE_ORIGIN_DISPLAY } from "../../../constants";
import { idbGet } from "../../storage/db";
import { getRegistry } from "../engines";
import { onWindowEvent } from "../../dom/window-event";

declare global {
  interface Window {
    __DEGOOG_ENGINE_ORIGINS__?: string;
  }
}

const t = window.scopedT("themes/degoog");

let _lookup: OriginLookup | null = null;
let _inflight: Promise<OriginLookup> | null = null;
let _mode: EngineOriginDisplay | null = null;

onWindowEvent("extensions-saved", () => {
  _lookup = null;
  _inflight = null;
  _mode = null;
});

const _instanceMode = (): EngineOriginDisplay => {
  const value = window.__DEGOOG_ENGINE_ORIGINS__;
  return isOriginDisplay(value) ? value : DEFAULT_ENGINE_ORIGIN_DISPLAY;
};

const _displayMode = async (): Promise<EngineOriginDisplay> => {
  if (_mode) return _mode;
  try {
    const saved = await idbGet<string>(ENGINE_ORIGIN_DISPLAY);
    _mode = isOriginDisplay(saved) ? saved : _instanceMode();
  } catch (err) {
    console.warn("[origins] could not read the display preference", err);
    _mode = _instanceMode();
  }
  return _mode;
};

const _lookupOrigins = async (): Promise<OriginLookup> => {
  if (_lookup) return _lookup;
  if (!_inflight) {
    _inflight = getRegistry()
      .then((registry) => {
        const found = buildOriginLookup(registry.engines);
        _lookup = found;
        _inflight = null;
        return found;
      })
      .catch((err) => {
        console.warn("[origins] engine registry lookup failed", err);
        _inflight = null;
        return emptyOriginLookup();
      });
  }
  return _inflight;
};

export const originSlot = (engineName: string, engineId?: string): JSX.Element => (
  <EngineOriginSlot engineName={engineName} engineId={engineId} />
);

const _glyph = (origin: EngineOrigin): HTMLElement => {
  const glyph = document.createElement("i");
  glyph.className = `fa-solid ${origin.glyph} engine-origin-glyph`;
  return glyph;
};

const _image = (slot: HTMLElement, src: string): HTMLElement => {
  const icon = document.createElement("img");
  icon.className = "engine-origin-icon";
  icon.src = src;
  icon.alt = "";
  icon.loading = "lazy";
  icon.addEventListener("error", () => slot.remove());
  return icon;
};

const _artwork = (
  slot: HTMLElement,
  origin: EngineOrigin,
  mode: EngineOriginDisplay,
): HTMLElement | null => {
  if (mode === EngineOriginDisplay.Favicon && origin.favicon) {
    return _image(slot, origin.favicon);
  }
  if (origin.icon) return _image(slot, origin.icon);
  if (origin.glyph) return _glyph(origin);
  return null;
};

const _paintOne = (
  slot: HTMLElement,
  origin: EngineOrigin,
  mode: EngineOriginDisplay,
): void => {
  if (mode === EngineOriginDisplay.Favicon && origin.favicon === "") {
    slot.remove();
    return;
  }
  const artwork = _artwork(slot, origin, mode);
  if (!artwork) return;
  const label = t("search-templates.sidebar.engine-origin", {
    source: origin.label,
  });
  slot.title = label;
  slot.setAttribute("aria-label", label);
  slot.replaceChildren(artwork);
};

const _originFor = (
  slot: HTMLElement,
  origins: OriginLookup,
): EngineOrigin | undefined =>
  findOrigin(origins, slot.dataset.engineId, slot.dataset.engine ?? "");

export const paintOrigins = async (root: HTMLElement): Promise<void> => {
  const slots = Array.from(
    root.querySelectorAll<HTMLElement>(".engine-origin:empty"),
  );
  if (slots.length === 0) return;
  const mode = await _displayMode();
  if (mode === EngineOriginDisplay.Off) {
    slots.forEach((slot) => slot.remove());
    return;
  }
  const origins = await _lookupOrigins();
  slots.forEach((slot) => {
    const origin = _originFor(slot, origins);
    if (origin) _paintOne(slot, origin, mode);
  });
};
