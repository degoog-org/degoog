import type { Child } from "../../tribute/types";
import { Icon } from "../primitives/icon";

const ICONS = {
  info: "circle-info",
  success: "circle-check",
  warning: "triangle-exclamation",
  error: "circle-xmark",
} as const;

export type NoticeVariant = keyof typeof ICONS;

export interface NoticeProps {
  variant?: NoticeVariant;
  class?: string;
  children?: Child;
}

export const Notice = ({
  variant = "info",
  class: extra,
  children,
}: NoticeProps): JSX.Element => (
  <div
    class={`degoog-notice degoog-notice--${variant}${extra ? ` ${extra}` : ""}`}
    role={variant === "error" ? "alert" : undefined}
  >
    <Icon name={ICONS[variant]} hidden={true} />
    <div>{children}</div>
  </div>
);
