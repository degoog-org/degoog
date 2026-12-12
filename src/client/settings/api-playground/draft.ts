import { FIELD_LOCATIONS, type FieldLocation } from "./field-input";
import type { RequestDraft } from "./request";

type FieldElement = HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement;

const _fieldValue = (el: FieldElement): string | File =>
  el instanceof HTMLInputElement && el.type === "file" ? (el.files?.[0] ?? "") : el.value.trim();

const _collect = (card: HTMLElement, location: FieldLocation): Record<string, string | File> =>
  Object.fromEntries(
    [...card.querySelectorAll<FieldElement>(`[data-api-in="${location}"]`)].map((el) => [
      el.dataset.apiName ?? "",
      _fieldValue(el),
    ]),
  );

const _strings = (values: Record<string, string | File>): Record<string, string> =>
  Object.fromEntries(
    Object.entries(values).filter((entry): entry is [string, string] => typeof entry[1] === "string"),
  );

export const draftOf = (card: HTMLElement): RequestDraft => {
  const [params, query, headers, form] = FIELD_LOCATIONS.map((location) => _collect(card, location));
  return {
    params: _strings(params ?? {}),
    query: _strings(query ?? {}),
    headers: _strings(headers ?? {}),
    form: form ?? {},
    extraQuery: card.querySelector<HTMLInputElement>("[data-api-extra-query]")?.value ?? "",
    body: card.querySelector<HTMLTextAreaElement>("[data-api-body]")?.value ?? "",
    file: card.querySelector<HTMLInputElement>("[data-api-body-file]")?.files?.[0] ?? null,
  };
};
