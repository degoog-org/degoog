export interface IconProps {
  name: string;
  label?: string | null;
  hidden?: boolean;
}

const FULL_NAME = /(?:^|\s)fa-/;

const _iconClass = (name: string): string => (FULL_NAME.test(name) ? name : `fa-solid fa-${name}`);

export const Icon = ({ name, label, hidden }: IconProps): JSX.Element => (
  <i class={_iconClass(name)} aria-label={label || null} aria-hidden={hidden ? "true" : null}></i>
);
