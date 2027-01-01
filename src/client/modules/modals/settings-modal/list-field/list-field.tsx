import { Button } from "../../../../../shared/ui/components/primitives/button";
import { render } from "../../../../../shared/ui/tribute/dom";
import { initDragOrder } from "../../../../utils/dom/drag-order";
import { initFileUpload } from "../../../../utils/file-upload/file-upload";
import { ExtField } from "../fields/ext-field";
import { fieldDesc } from "../fields/field-desc";
import { ListFieldRow } from "./list-field-row";
import {
  HEX_RE,
  normalizeHex,
  uploadExtensionFile,
  validateFileSize,
} from "../fields/field-widgets";
import {
  defaultListRow,
  parseListValue,
  serializeRows,
  rowSummary,
  type ListRow,
} from "./list-field-data";
import type { ExtensionMeta } from "../../../../types/extension";
import { isFieldVisible } from "../../../../../shared/settings/visible-when";
import type { SettingField } from "../../../../../shared/settings/setting-field";
import { initListClip } from "./list-clip";

const t = window.scopedT("core");

export const ListField = ({
  field,
  ext,
}: {
  field: SettingField;
  ext: ExtensionMeta;
}): JSX.Element => {
  const itemSchema = field.itemSchema ?? [];
  const rows = parseListValue(
    ext.settings[field.key] ?? field.default,
    itemSchema,
  );
  return (
    <ExtField
      fieldKey={field.key}
      type="list"
      extra={{
        "data-item-schema": encodeURIComponent(JSON.stringify(itemSchema)),
      }}
    >
      <label class="ext-field-label">{field.label}</label>
      <div class="ext-list">
        <div class="ext-list-rows">
          {rows.map((row, at) => (
            <ListFieldRow key={String(at)} row={row} itemSchema={itemSchema} />
          ))}
        </div>
        <Button type="button" variant="show-all" hidden={true} />
        <button
          type="button"
          class="ext-list-add btn btn--secondary degoog-btn degoog-btn--secondary"
        >
          {field.addLabel || t("settings-page.modal.field-add")}
        </button>
      </div>
      <input
        type="hidden"
        id={`field-${field.key}`}
        class="ext-field-list-value"
      />
      {fieldDesc(field.description)}
    </ExtField>
  );
};

const _readSchema = (fieldEl: HTMLElement): SettingField[] => {
  try {
    const encoded = fieldEl.dataset.itemSchema || "";
    const parsed = JSON.parse(
      encoded ? decodeURIComponent(encoded) : "[]",
    ) as unknown;
    return Array.isArray(parsed) ? (parsed as SettingField[]) : [];
  } catch {
    return [];
  }
};

const _collectRow = (
  rowEl: HTMLElement,
  itemSchema: SettingField[],
): ListRow => {
  const row: ListRow = {};
  rowEl.querySelectorAll<HTMLElement>(".ext-list-subfield").forEach((input) => {
    const key = input.dataset.subkey;
    if (!key) return;
    if (input.dataset.subtype === "toggle") {
      row[key] = (input as HTMLInputElement).checked ? "true" : "false";
    } else {
      row[key] = (input as HTMLInputElement | HTMLTextAreaElement).value.trim();
    }
  });
  for (const sub of itemSchema) {
    if (!(sub.key in row)) row[sub.key] = "";
  }
  return row;
};

export const initListFields = (container: HTMLElement, extId: string): void => {
  container
    .querySelectorAll<HTMLElement>(".ext-field[data-type='list']")
    .forEach((fieldEl) => _initOne(fieldEl, extId));
};

const _bindHexSub = (rowEl: HTMLElement, onChange: () => void): void => {
  rowEl.querySelectorAll<HTMLElement>(".ext-list-sub").forEach((sub) => {
    const text = sub.querySelector<HTMLInputElement>(".ext-list-hex-text");
    const color = sub.querySelector<HTMLInputElement>(".ext-list-hex-color");
    if (!text || !color) return;
    text.addEventListener("input", () => {
      if (HEX_RE.test(text.value.trim()))
        color.value = normalizeHex(text.value);
    });
    color.addEventListener("input", () => {
      text.value = color.value;
      onChange();
    });
  });
};

const _bindRangeSub = (rowEl: HTMLElement): void => {
  rowEl
    .querySelectorAll<HTMLInputElement>(".ext-list-range")
    .forEach((range) => {
      const out = range.parentElement?.querySelector<HTMLElement>(
        ".ext-list-range-value",
      );
      range.addEventListener("input", () => {
        if (out) out.textContent = range.value;
      });
    });
};

const _bindFileSub = (
  rowEl: HTMLElement,
  extId: string,
  onChange: () => void,
): void => {
  rowEl.querySelectorAll<HTMLElement>(".ext-list-sub--file").forEach((sub) => {
    const hidden = sub.querySelector<HTMLInputElement>(".ext-list-file-value");
    const status = sub.querySelector<HTMLElement>(".ext-list-file-status");
    const key = hidden?.dataset.subkey;
    if (!hidden || !key) return;

    const setStatus = (text: string): void => {
      if (!status) return;
      status.textContent = text;
      status.hidden = text === "";
    };

    let latest = 0;
    const handle = initFileUpload(sub, async (file) => {
      const attempt = ++latest;
      if (!file) {
        hidden.value = "";
        setStatus("");
        onChange();
        return;
      }
      const sizeError = validateFileSize(sub, file);
      if (sizeError) {
        setStatus(sizeError);
        handle?.reset();
        return;
      }
      setStatus(t("settings-page.modal.field-uploading"));
      const path = await uploadExtensionFile(extId, key, file).catch(
        () => null,
      );
      if (attempt !== latest) return;
      if (!path) {
        setStatus(t("settings-page.modal.field-upload-failed"));
        handle?.reset();
        return;
      }
      hidden.value = path;
      setStatus("");
      onChange();
    });
  });
};

const _initOne = (fieldEl: HTMLElement, extId: string): void => {
  const itemSchema = _readSchema(fieldEl);
  const rowsEl = fieldEl.querySelector<HTMLElement>(".ext-list-rows");
  const addBtn = fieldEl.querySelector<HTMLElement>(".ext-list-add");
  const link = fieldEl.querySelector<HTMLButtonElement>(".settings-show-all");
  const hidden = fieldEl.querySelector<HTMLInputElement>(
    ".ext-field-list-value",
  );
  if (!rowsEl || !addBtn || !link || !hidden) return;

  const clip = initListClip(rowsEl, link);

  const sync = (): void => {
    const rows = [...rowsEl.querySelectorAll<HTMLElement>(".ext-list-row")].map(
      (rowEl) => _collectRow(rowEl, itemSchema),
    );
    hidden.value = serializeRows(rows, itemSchema);
  };

  const updateSummary = (rowEl: HTMLElement): void => {
    const summary = rowEl.querySelector<HTMLElement>(".ext-list-row-summary");
    if (summary) {
      summary.textContent =
        rowSummary(_collectRow(rowEl, itemSchema), itemSchema) || "…";
    }
  };

  const syncRowVisibility = (rowEl: HTMLElement): void => {
    const row = _collectRow(rowEl, itemSchema);
    rowEl
      .querySelectorAll<HTMLElement>(".ext-list-sub-wrap")
      .forEach((wrap) => {
        const sub = itemSchema.find((f) => f.key === wrap.dataset.subwrap);
        if (sub) wrap.hidden = !isFieldVisible(sub, itemSchema, row);
      });
  };

  const bindRow = (rowEl: HTMLElement): void => {
    const editor = rowEl.querySelector<HTMLElement>(".ext-list-row-editor");
    rowEl.querySelector(".ext-list-row-edit")?.addEventListener("click", () => {
      if (editor) editor.hidden = !editor.hidden;
    });
    rowEl
      .querySelector(".ext-list-row-remove")
      ?.addEventListener("click", () => {
        rowEl.remove();
        sync();
        clip.refresh();
      });
    const rowChanged = (): void => {
      updateSummary(rowEl);
      syncRowVisibility(rowEl);
      sync();
    };
    rowEl
      .querySelectorAll<HTMLElement>(".ext-list-subfield")
      .forEach((input) => {
        input.addEventListener("input", rowChanged);
        input.addEventListener("change", rowChanged);
      });
    _bindHexSub(rowEl, rowChanged);
    _bindRangeSub(rowEl);
    _bindFileSub(rowEl, extId, rowChanged);
  };

  rowsEl
    .querySelectorAll<HTMLElement>(".ext-list-row")
    .forEach((rowEl) => bindRow(rowEl));

  initDragOrder(rowsEl, {
    itemSelector: ".ext-list-row",
    handleSelector: "[data-drag-handle]",
    onReorder: () => sync(),
  });

  addBtn.addEventListener("click", () => {
    const wrap = document.createElement("div");
    render(
      <ListFieldRow row={defaultListRow(itemSchema)} itemSchema={itemSchema} />,
      wrap,
    );
    const rowEl = wrap.firstElementChild as HTMLElement | null;
    if (!rowEl) return;
    const editor = rowEl.querySelector<HTMLElement>(".ext-list-row-editor");
    if (editor) editor.hidden = false;
    clip.open();
    rowsEl.appendChild(rowEl);
    bindRow(rowEl);
    clip.refresh();
    sync();
    rowEl.querySelector<HTMLElement>(".ext-list-subfield")?.focus();
  });

  sync();
};
