export interface IconProps {
  name: string;
  label?: string | null;
}

const FULL_NAME = /(?:^|\s)fa-/;

const _iconClass = (name: string): string => (FULL_NAME.test(name) ? name : `fa-solid fa-${name}`);

export const Icon = ({ name, label }: IconProps): JSX.Element =>
  label ? <i class={_iconClass(name)} aria-label={label}></i> : <i class={_iconClass(name)}></i>;
