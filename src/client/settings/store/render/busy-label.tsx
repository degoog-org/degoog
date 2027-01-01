import { Spinner } from "../../../../shared/ui/components/feedback/spinner";

export const BusyLabel = ({ label }: { label: string }): JSX.Element => (
  <>
    <Spinner />
    {label}
  </>
);
