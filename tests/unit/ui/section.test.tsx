import { describe, expect, test } from "bun:test";
import { Section } from "../../../src/shared/ui/components/layout/section";
import { renderHtml } from "../../../src/shared/ui/tribute/html";

const PANEL = "settings-section ext-card degoog-panel degoog-panel--ext-card";

describe("Section", () => {
  test("is flat unless it's told to open", () => {
    expect(renderHtml(<Section heading="Cache">body</Section>)).toBe(
      `<section class="${PANEL}"><h2 class="settings-section-heading">Cache</h2>body</section>`,
    );
  });

  test("puts the icon next to the heading and the badge inside it", () => {
    expect(
      renderHtml(
        <Section
          heading="Cache"
          icon="fa-solid fa-memory"
          badge="new"
          desc="Fast"
        />,
      ),
    ).toBe(
      `<section class="${PANEL}"><div class="setting-section-heading-wrapper">` +
        '<h2 class="settings-section-heading">Cache<span class="degoog-badge degoog-badge--experimental">new</span></h2>' +
        '<div class="floating-section-icon"><i class="fa-solid fa-memory"></i></div></div>' +
        '<p class="settings-desc">Fast</p></section>',
    );
  });

  test.each([
    [false, `${PANEL} degoog-accordion settings-accordion mine`],
    [true, `${PANEL} degoog-accordion settings-accordion open mine`],
  ])(
    "prints the accordion classes in the order themes know, open %p",
    (open, classes) => {
      const html = renderHtml(
        <Section heading="Cache" class="mine" collapsible={true} open={open} />,
      );
      expect(html).toStartWith(`<section class="${classes}">`);
      expect(html).toContain(`aria-expanded="${open}"`);
    },
  );
});
