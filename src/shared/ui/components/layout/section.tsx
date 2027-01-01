import { Desc } from "../forms/desc";
import { Badge } from "../primitives/badge";
import { Icon } from "../primitives/icon";
import type { Child } from "../../tribute/types";

const SECTION_CLASS =
  "settings-section ext-card degoog-panel degoog-panel--ext-card";
const COLLAPSIBLE_CLASS = "degoog-accordion settings-accordion";

export interface SectionProps {
  id?: string;
  class?: string;
  icon?: string;
  heading: string;
  badge?: string;
  desc?: string;
  collapsible?: boolean;
  open?: boolean;
  hidden?: boolean;
  children?: Child;
}

const _Heading = ({
  heading,
  badge,
  collapsible,
  open,
}: Pick<
  SectionProps,
  "heading" | "badge" | "collapsible" | "open"
>): JSX.Element => (
  <h2 class="settings-section-heading">
    {collapsible ? (
      <button
        type="button"
        class="settings-accordion-button"
        aria-expanded={String(open)}
      >
        {heading}
      </button>
    ) : (
      heading
    )}
    {badge ? <Badge modifier="experimental">{badge}</Badge> : null}
  </h2>
);

const _FloatingIcon = ({ icon }: { icon: string }): JSX.Element => (
  <div class="floating-section-icon">
    <Icon name={icon} />
  </div>
);

const _Collapsible = ({
  icon,
  heading,
  badge,
  desc,
  open,
  children,
}: SectionProps): JSX.Element => (
  <>
    <div
      class="setting-section-heading-wrapper settings-accordion-toggle"
      data-settings-accordion=""
    >
      <div class="settings-accordion-title">
        <_Heading
          heading={heading}
          badge={badge}
          collapsible={true}
          open={open}
        />
        {desc ? (
          <p class="settings-desc settings-accordion-summary">{desc}</p>
        ) : null}
      </div>
      <div class="settings-accordion-icons">
        {icon ? <_FloatingIcon icon={icon} /> : null}
        <Icon name="fa-solid fa-chevron-down accordion-chevron" />
      </div>
    </div>
    <div class="degoog-accordion-body settings-accordion-body">{children}</div>
  </>
);

const _Flat = ({
  icon,
  heading,
  badge,
  desc,
  children,
}: SectionProps): JSX.Element => {
  const title = <_Heading heading={heading} badge={badge} />;
  return (
    <>
      {icon ? (
        <div class="setting-section-heading-wrapper">
          {title}
          <_FloatingIcon icon={icon} />
        </div>
      ) : (
        title
      )}
      {desc ? <Desc text={desc} /> : null}
      {children}
    </>
  );
};

export const Section = ({
  id,
  class: extra,
  collapsible = false,
  open = false,
  hidden,
  ...content
}: SectionProps): JSX.Element => (
  <section
    class={[
      SECTION_CLASS,
      collapsible && COLLAPSIBLE_CLASS,
      collapsible && open && "open",
      extra,
    ]
      .filter(Boolean)
      .join(" ")}
    id={id}
    hidden={hidden}
  >
    {collapsible ? (
      <_Collapsible {...content} open={open} />
    ) : (
      <_Flat {...content} />
    )}
  </section>
);
