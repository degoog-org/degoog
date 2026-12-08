import { Icon } from "../../../shared/ui/components/primitives/icon";

const t = window.scopedT("core");

export const SendLabel = ({ sending }: { sending: boolean }): JSX.Element => (
  <>
    <Icon name={sending ? "fa-solid fa-stop" : "fa-solid fa-paper-plane"} />{" "}
    {t(sending ? "api-playground.ui.stop" : "api-playground.ui.send")}
  </>
);
