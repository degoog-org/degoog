import { describe, expect, test } from "bun:test";
import { Accordion } from "../../../src/shared/ui/components/layout/accordion";
import { CHEVRON_SVG } from "../../../src/shared/ui/components/layout/chevron";
import { Grid } from "../../../src/shared/ui/components/layout/grid";
import { List } from "../../../src/shared/ui/components/layout/list";
import { Icon } from "../../../src/shared/ui/components/primitives/icon";
import { Stat } from "../../../src/shared/ui/components/primitives/stat";
import { renderHtml } from "../../../src/shared/ui/tribute/html";

describe("components for extensions", () => {
  test("Accordion opens without a script", () => {
    expect(
      renderHtml(
        <Accordion title="Mon" open>
          rain
        </Accordion>,
      ),
    ).toBe(
      `<details class="degoog-accordion" open><summary class="degoog-accordion-toggle">Mon${CHEVRON_SVG}</summary><div class="degoog-accordion-body">rain</div></details>`,
    );
    expect(renderHtml(<Accordion title="Mon" />)).not.toContain(" open");
  });

  test("Grid takes a number of columns", () => {
    expect(
      renderHtml(
        <Grid columns={4} class="now">
          a
        </Grid>,
      ),
    ).toBe(`<div class="degoog-columns now" style="--columns: 4">a</div>`);
  });

  test("a Grid that scrolls can be reached with the keyboard", () => {
    expect(
      renderHtml(
        <Grid scroll label="Hours">
          a
        </Grid>,
      ),
    ).toBe(
      `<div class="degoog-strip degoog-scrollbar" role="region" aria-label="Hours" tabindex="0"><div>a</div></div>`,
    );
  });

  test("a Grid that only scrolls on a computer, with cards in it while it waits", () => {
    const row = renderHtml(
      <Grid scroll="desktop" waiting={2} label="News">
        {undefined}
      </Grid>,
    );
    expect(row).toStartWith(
      `<div class="degoog-strip degoog-scrollbar degoog-strip--desktop" role="region" aria-label="News" aria-busy="true" tabindex="0"><div>`,
    );
    expect(row.match(/degoog-card--waiting/g)).toHaveLength(2);
    expect(row.match(/aria-hidden="true"/g)).toHaveLength(2);
  });

  test("a Grid stops waiting as soon as it has a list, an empty one too", () => {
    expect(renderHtml(<Grid waiting={2}>{[]}</Grid>)).toBe(
      `<div class="degoog-columns" style="--columns: 2"></div>`,
    );
    expect(
      renderHtml(
        <Grid waiting={2}>
          <b>a</b>
        </Grid>,
      ),
    ).toBe(`<div class="degoog-columns" style="--columns: 2"><b>a</b></div>`);
  });

  test("List prints nothing when there is nothing in it", () => {
    expect(
      renderHtml(
        <p>
          <List items={[]} />
        </p>,
      ),
    ).toBe("<p></p>");
    expect(renderHtml(<List items={["a", <b>b</b>]} />)).toBe(
      `<ul class="degoog-list"><li>a</li><li><b>b</b></li></ul>`,
    );
  });

  test("Stat shows a dash when the value is missing, and 0 as 0", () => {
    expect(renderHtml(<Stat label="Wind" icon="wind" />)).toBe(
      `<div class="degoog-stat"><i class="fa-solid fa-wind"></i><span class="degoog-stat-label">Wind</span><strong class="degoog-stat-value"><bdi>-</bdi></strong></div>`,
    );
    expect(renderHtml(<Stat label="Wind" value={0} />)).toContain(
      "<bdi>0</bdi>",
    );
    expect(
      renderHtml(
        <Stat label="Tip" value="4">
          2 each
        </Stat>,
      ),
    ).toBe(
      `<div class="degoog-stat"><span class="degoog-stat-label">Tip</span><strong class="degoog-stat-value"><bdi>4</bdi></strong><small>2 each</small></div>`,
    );
  });

  test.each([
    ["droplet", "fa-solid fa-droplet"],
    ["fa-solid fa-check", "fa-solid fa-check"],
    ["fa-brands fa-github", "fa-brands fa-github"],
  ])("Icon %s", (name, full) => {
    expect(renderHtml(<Icon name={name} />)).toBe(`<i class="${full}"></i>`);
  });
});
