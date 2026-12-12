import type { ApiOperation } from "../../../shared/api-doc";
import { EVENT_STREAM_MIME } from "../../../shared/streams/event-stream";
import { render } from "../../../shared/ui/tribute/dom";
import { ResponseMeta } from "./response-meta";
import { ResponseView, type ResponseKind } from "./response-view";

const t = window.scopedT("core");

const MAX_TEXT_CHARS = 200_000;
const TEXTUAL_TYPES = new Set(["application/javascript", "application/xml", "application/xhtml+xml"]);
const OUTPUT_SELECTOR = "[data-api-output]";

const _blobUrls = new WeakMap<HTMLElement, string>();

const _contentType = (res: Response): string =>
  (res.headers.get("content-type") ?? "").split(";")[0]?.trim().toLowerCase() ?? "";

const _responseKindOf = (res: Response): ResponseKind => {
  if (res.type === "opaqueredirect") return "redirect";
  const type = _contentType(res);
  if (res.status === 204) return "empty";
  if (!type) return "binary";
  if (type === EVENT_STREAM_MIME) return "sse";
  if (type.includes("json")) return "json";
  if (type.startsWith("image/")) return "image";
  if (type.startsWith("text/") || TEXTUAL_TYPES.has(type)) return "text";
  return "binary";
};

const _clip = (text: string): string =>
  text.length > MAX_TEXT_CHARS ? `${text.slice(0, MAX_TEXT_CHARS)}\n${t("api-playground.ui.truncated")}` : text;

const _pretty = (text: string): string => {
  try {
    return JSON.stringify(JSON.parse(text), null, 2);
  } catch {
    return text;
  }
};

const _filenameOf = (res: Response, op: ApiOperation): string => {
  const disposition = res.headers.get("content-disposition") ?? "";
  const match = /filename="?([^";]+)"?/i.exec(disposition);
  return match?.[1] ?? `${op.id}.bin`;
};

const _swapBlobUrl = (target: HTMLElement, blob: Blob): string => {
  const previous = _blobUrls.get(target);
  if (previous) URL.revokeObjectURL(previous);
  const url = URL.createObjectURL(blob);
  _blobUrls.set(target, url);
  return url;
};

export function releaseResponses(container: HTMLElement): void {
  container.querySelectorAll<HTMLElement>("[data-api-response]").forEach((target) => {
    const url = _blobUrls.get(target);
    if (url) URL.revokeObjectURL(url);
    _blobUrls.delete(target);
  });
}

const _statusModifier = (status: number): string =>
  status >= 500 ? "api-error" : status >= 400 ? "api-warn" : "api-ok";

const _meta = (res: Response, startedAt: number): JSX.Element => (
  <ResponseMeta
    status={res.type === "opaqueredirect" ? "3xx" : String(res.status)}
    modifier={_statusModifier(res.status)}
    elapsedMs={Math.round(performance.now() - startedAt)}
    contentType={_contentType(res)}
  />
);

async function _streamInto(res: Response, target: HTMLElement): Promise<void> {
  const output = target.querySelector<HTMLElement>(OUTPUT_SELECTOR);
  const reader = res.body?.getReader();
  if (!output || !reader) return;
  const decoder = new TextDecoder();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      output.append(decoder.decode(value, { stream: true }));
      output.scrollTop = output.scrollHeight;
    }
    output.append(`\n${t("api-playground.ui.stream-closed")}`);
  } catch (err) {
    if ((err as Error).name !== "AbortError") console.warn("[api-playground] stream read failed", err);
    output.append(`\n${t("api-playground.ui.stream-stopped")}`);
  }
}

export async function showResponse(
  res: Response,
  op: ApiOperation,
  target: HTMLElement,
  startedAt: number,
): Promise<void> {
  const kind = _responseKindOf(res);
  const meta = _meta(res, startedAt);
  if (kind === "sse") {
    render(<ResponseView kind={kind} meta={meta} text="" />, target);
    await _streamInto(res, target);
    return;
  }
  if (kind === "image" || kind === "binary") {
    const blob = await res.blob();
    if (!blob.size) {
      render(<ResponseView kind="empty" meta={meta} />, target);
      return;
    }
    const url = _swapBlobUrl(target, blob);
    render(
      <ResponseView kind={kind} meta={meta} url={url} size={blob.size} filename={_filenameOf(res, op)} />,
      target,
    );
    return;
  }
  const text = kind === "redirect" || kind === "empty" ? "" : _clip(await res.text());
  render(<ResponseView kind={kind} meta={meta} text={kind === "json" ? _pretty(text) : text} />, target);
}

export function showFailure(target: HTMLElement, err: unknown): void {
  const aborted = (err as Error)?.name === "AbortError";
  render(
    <ResponseView
      kind="error"
      meta={null}
      text={aborted ? t("api-playground.ui.request-cancelled") : t("api-playground.ui.request-failed")}
    />,
    target,
  );
}
