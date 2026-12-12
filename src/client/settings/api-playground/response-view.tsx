const t = window.scopedT("core");

export type ResponseKind = "json" | "sse" | "image" | "text" | "binary" | "redirect" | "empty" | "error";

const NOTICES: Partial<Record<ResponseKind, string>> = {
  redirect: "api-playground.ui.redirect-opaque",
  empty: "api-playground.ui.empty-response",
};

export interface ResponseViewProps {
  kind: ResponseKind;
  meta: JSX.Element | null;
  text?: string;
  url?: string;
  size?: number;
  filename?: string;
}

const _body = ({ kind, text, url, size, filename }: ResponseViewProps): JSX.Element => {
  const notice = NOTICES[kind];
  if (notice) return <p class="settings-row-desc">{t(notice)}</p>;
  if (kind === "image") return <img class="api-playground-image" src={url} alt="" />;
  if (kind === "binary") {
    return (
      <p class="settings-row-desc">
        {t("api-playground.ui.binary-response", { size: (size ?? 0).toLocaleString() })}{" "}
        <a href={url} download={filename}>
          {t("api-playground.ui.download")}
        </a>
      </p>
    );
  }
  if (kind === "error") return <p class="settings-row-desc api-playground-error">{text}</p>;
  return (
    <pre class="api-playground-output" data-api-output="">
      {text ?? ""}
    </pre>
  );
};

export const ResponseView = (props: ResponseViewProps): JSX.Element => (
  <div class="api-playground-response">
    {props.meta}
    {_body(props)}
  </div>
);
