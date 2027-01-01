import type { Child } from "../../tribute/types";
import { FieldText, type FieldTexts } from "./field-text";

const TEXTS = ["label", "hint", "error"] as const;

interface Split<P> {
  texts: FieldTexts | null;
  control: P;
}

export const splitTexts = <P extends object>(
  props: P & FieldTexts,
): Split<P> => {
  const { label, hint, error, ...rest } = props;
  const control = (error
    ? { ...rest, "aria-invalid": "true" }
    : rest) as unknown as P;
  return {
    texts: TEXTS.some((name) => name in props) ? { label, hint, error } : null,
    control,
  };
};

export const Field = ({
  texts,
  children,
}: {
  texts: FieldTexts;
  children?: Child;
}): JSX.Element => (
  <label class="degoog-field">
    <FieldText label={texts.label} hint={texts.hint} />
    {children}
    <FieldText error={texts.error} />
  </label>
);
