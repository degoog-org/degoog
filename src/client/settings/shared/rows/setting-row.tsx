import { Checkbox } from "../../../../shared/ui/components/primitives/checkbox";
import { Switch } from "../../../../shared/ui/components/primitives/switch";
import type { Child } from "../../../../shared/ui/tribute/types";
import { SettingText } from "./setting-text";

export type SettingRowVariant = "control" | "stack" | "switch" | "check";

interface BaseProps {
  label?: string;
  desc?: Child;
  dep?: string;
}

interface ControlRowProps extends BaseProps {
  variant?: "control" | "stack";
  id?: string;
  forId?: string;
  hidden?: boolean;
  class?: string;
  children?: Child;
}

interface ToggleRowProps extends BaseProps {
  variant: "switch" | "check";
  id: string;
  label: string;
  main?: boolean;
  checked?: boolean;
}

export type SettingRowProps = ControlRowProps | ToggleRowProps;

const ROW_CLASSES: Record<SettingRowVariant, string> = {
  control: "settings-row",
  stack: "settings-row settings-row--stack",
  switch: "settings-row settings-row--switch",
  check: "settings-row settings-row--check degoog-checkbox-wrap",
};

const _ToggleRow = ({
  variant,
  id,
  label,
  desc,
  main,
  dep,
  checked,
}: ToggleRowProps): JSX.Element => {
  const text = <SettingText label={label} desc={desc} />;
  const toggle = {
    variant: "row",
    id,
    class: "settings-toggle",
    checked: checked === true,
  } as const;
  return (
    <label
      class={
        main
          ? `${ROW_CLASSES[variant]} settings-row--main`
          : ROW_CLASSES[variant]
      }
      data-dep={dep}
    >
      {variant === "check"
        ? [<Checkbox {...toggle} />, text]
        : [text, <Switch {...toggle} />]}
    </label>
  );
};

const _ControlRow = ({
  variant = "control",
  id,
  label,
  desc,
  forId,
  dep,
  hidden,
  class: extra,
  children,
}: ControlRowProps): JSX.Element => (
  <div
    class={extra ? `${ROW_CLASSES[variant]} ${extra}` : ROW_CLASSES[variant]}
    id={id}
    data-dep={dep}
    hidden={hidden}
  >
    {label || desc ? (
      <SettingText label={label} desc={desc} forId={forId} />
    ) : null}
    <div
      class={variant === "stack" ? "settings-row-full" : "settings-row-control"}
    >
      {children}
    </div>
  </div>
);

const _isToggle = (props: SettingRowProps): props is ToggleRowProps =>
  props.variant === "switch" || props.variant === "check";

export const SettingRow = (props: SettingRowProps): JSX.Element =>
  _isToggle(props) ? <_ToggleRow {...props} /> : <_ControlRow {...props} />;
