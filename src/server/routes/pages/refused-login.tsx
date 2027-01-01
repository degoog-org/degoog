import type { Translate } from "../../types/extension";

export const REFUSED_LOGIN_PLACE = "__REFUSED_LOGIN__";

interface RefusedLoginProps {
  t: Translate;
  locale?: string;
  href: string;
}

export const RefusedLogin = ({
  t,
  locale,
  href,
}: RefusedLoginProps): JSX.Element => (
  <p class="refused-login" role="alert">
    {t("settings-page.gate.refused", undefined, locale)}{" "}
    <a href={href}>{t("settings-page.gate.try-again", undefined, locale)}</a>
  </p>
);
