export type FieldVariant = "settings" | "dialog";

export const FIELD_LOOKS = ["variant", "class"] as const;

export const fieldClass = (
  variant: FieldVariant = "settings",
  extra?: string,
): string => {
  const own = extra ? ` ${extra}` : "";
  return variant === "dialog"
    ? `ext-field-input${own} degoog-input`
    : `degoog-input${own}`;
};
