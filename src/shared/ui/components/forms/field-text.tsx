import type { Child } from "../../tribute/types";

export interface FieldTexts {
  label?: Child;
  hint?: Child;
  error?: Child;
}

export const FieldText = ({ label, hint, error }: FieldTexts): JSX.Element => (
  <>
    {label ? (
      <span key="label" class="degoog-field-label">
        {label}
      </span>
    ) : null}
    {hint ? <small key="hint">{hint}</small> : null}
    {error ? (
      <small key="error" class="degoog-field-error" aria-live="polite">
        {error}
      </small>
    ) : null}
  </>
);
