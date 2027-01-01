import { Button } from "../../../shared/ui/components/primitives/button";

const STORE_TAB = "store";

const _openStoreTab = (): void => {
  document.querySelector<HTMLButtonElement>(`[data-tab="${STORE_TAB}"]`)?.click();
};

export const StoreLinkButton = ({ label }: { label: string }): JSX.Element => (
  <Button
    variant="link"
    type="button"
    data-switch-tab={STORE_TAB}
    onClick={_openStoreTab}
  >
    {label}
  </Button>
);
