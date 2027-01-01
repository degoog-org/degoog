import type { Child, EventHandler, Props } from "../../tribute/types";

const LOOKS = {
  primary: "btn btn--primary degoog-btn degoog-btn--primary",
  secondary: "btn btn--secondary degoog-btn degoog-btn--secondary",
  danger: "btn btn--danger degoog-btn degoog-btn--danger",
  icon: "degoog-icon-btn",
  link: "degoog-link-btn",
} as const;

const CORE_LOOKS = {
  ...LOOKS,
  close: "ext-modal-close degoog-icon-btn",
  remove: "settings-score-remove degoog-icon-btn",
  add: "settings-score-add",
  linkish: "settings-linkish",
  "show-all": "settings-show-all",
  store: "store-icon-btn",
  "store-show-all": "store-show-all",
  bare: "degoog-btn",
  "bare-primary": "degoog-btn degoog-btn--primary",
  "bare-secondary": "degoog-btn degoog-btn--secondary",
} as const;

export type ButtonVariant = keyof typeof LOOKS;
export type CoreButtonVariant = keyof typeof CORE_LOOKS;

interface SharedButtonProps {
  class?: string;
  id?: string;
  type?: "button" | "submit" | "reset";
  href?: string;
  title?: string;
  disabled?: boolean;
  onClick?: EventHandler;
  children?: Child;
  [attribute: string]: unknown;
}

export interface ButtonProps extends SharedButtonProps {
  variant?: ButtonVariant;
}

export interface CoreButtonProps extends SharedButtonProps {
  variant?: CoreButtonVariant;
}

export const buttonClass = (variant: CoreButtonVariant, extra?: string): string =>
  extra ? `${CORE_LOOKS[variant]} ${extra}` : CORE_LOOKS[variant];

const _attributes = (props: CoreButtonProps): Props => {
  const out: Props = {};
  if (props.type === undefined) {
    out.class = "";
    if (props.href === undefined) out.type = "button";
  }
  for (const [name, value] of Object.entries(props)) {
    if (name === "children" || value === undefined) continue;
    out[name === "variant" ? "class" : name] = value as Props[string];
  }
  out.class = buttonClass(props.variant ?? "secondary", props.class);
  return out;
};

export const Button = (props: CoreButtonProps): JSX.Element =>
  props.href === undefined ? (
    <button {..._attributes(props)}>{props.children}</button>
  ) : (
    <a {..._attributes(props)}>{props.children}</a>
  );
