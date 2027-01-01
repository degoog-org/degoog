import { Spinner } from "../feedback/spinner";
import { attributesWithClass } from "./attributes";
import { COPY_ATTR } from "./copy-attribute";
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
  copy?: string | number;
  busy?: boolean;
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

export const buttonClass = (
  variant: CoreButtonVariant,
  extra?: string,
): string => (extra ? `${CORE_LOOKS[variant]} ${extra}` : CORE_LOOKS[variant]);

const _defaults = ({ type, href }: CoreButtonProps): Props => {
  if (type !== undefined) return {};
  return href === undefined ? { class: "", type: "button" } : { class: "" };
};

const _extras = ({ copy, busy }: CoreButtonProps): Props => ({
  ...(copy === undefined ? {} : { [COPY_ATTR]: String(copy) }),
  ...(busy ? { "aria-busy": "true", disabled: true } : {}),
});

const _attributes = (props: CoreButtonProps): Props => ({
  ..._defaults(props),
  ...attributesWithClass(
    props,
    buttonClass(props.variant ?? "secondary", props.class),
    ["variant", "class"],
  ),
});

export const Button = ({
  copy,
  busy,
  ...props
}: CoreButtonProps): JSX.Element => {
  const attributes = { ..._attributes(props), ..._extras({ copy, busy }) };
  if (props.href !== undefined) return <a {...attributes}>{props.children}</a>;
  return (
    <button {...attributes}>
      {busy ? <Spinner key="busy" /> : null}
      {props.children}
    </button>
  );
};
