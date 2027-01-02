import { Section } from "../../../shared/ui/components/layout/section";
import type { Child } from "../../../shared/ui/tribute/types";

const t = window.scopedT("core");

export interface GeneralCardProps {
  id?: string;
  icon: string;
  headingKey: string;
  descKey?: string;
  children?: Child;
}

export const GeneralCard = ({ id, icon, headingKey, descKey, children }: GeneralCardProps): JSX.Element => (
  <Section
    id={id}
    class="settings-card"
    icon={icon}
    heading={t(headingKey)}
    desc={descKey ? t(descKey) : undefined}
  >
    {children}
  </Section>
);
