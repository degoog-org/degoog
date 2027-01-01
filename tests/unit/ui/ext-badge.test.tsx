import { afterAll, beforeAll, describe, expect, test } from "bun:test";
import * as sass from "sass";
import { installClientEnv } from "../../helpers/client-env";
import { renderHtml } from "../../../src/shared/ui/tribute/html";

const VARIANTS = [
  "proxy-exposed",
  "proxy-safe",
  "proxy-unknown",
  "restart-required",
  "old-system",
] as const;
const css = sass.compile("src/styles/style.scss", {
  silenceDeprecations: ["import"],
}).css;

let restore: () => void;
let ExtBadge: (typeof import("../../../src/client/settings/shared/ext-badge"))["ExtBadge"];

beforeAll(async () => {
  restore = installClientEnv({ t: (key) => `words of ${key}` });
  ({ ExtBadge } =
    await import("../../../src/client/settings/shared/ext-badge"));
});

afterAll(() => restore());

describe("the icons in front of an extension's name", () => {
  test.each(VARIANTS)(
    "%s can be reached with the keyboard and read",
    (variant) => {
      const html = renderHtml(<ExtBadge variant={variant} />);
      const text = /data-tooltip="([^"]+)"/.exec(html)?.[1];
      expect(text).toStartWith("words of ");
      expect(html).toContain(`aria-label="${text}"`);
      expect(html).toContain('tabindex="0"');
    },
  );

  test.each(VARIANTS)("the text of %s starts at the icon", (variant) => {
    const rule = [...css.matchAll(/([^{}]+)\{([^{}]*)\}/g)].find(([, names]) =>
      names
        .split(",")
        .some(
          (name) =>
            name.includes(`.degoog-badge--${variant}`) &&
            name.includes("[data-tooltip]") &&
            name.trim().endsWith("::after"),
        ),
    );
    expect(rule?.[2]).toContain("inset-inline-start: 0");
  });
});
