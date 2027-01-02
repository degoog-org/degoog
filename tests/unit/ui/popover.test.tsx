import { expect, test } from "bun:test";
import { Grid } from "../../../src/shared/ui/components/layout/grid";
import { Popover } from "../../../src/shared/ui/components/overlay/popover";
import { renderHtml } from "../../../src/shared/ui/tribute/html";

const BUTTON = /popovertarget="([^"]+)"/g;
const BOX =
  /class="degoog-dropdown degoog-popover" id="([^"]+)" popover="auto"/g;

const idsIn = (html: string, pattern: RegExp): string[] =>
  [...html.matchAll(pattern)].map(([, id]) => id);

test("each button opens its own box, also when two have the same label", () => {
  const shown = renderHtml(
    <>
      <Popover label="More">a</Popover>
      <Popover label="More">b</Popover>
    </>,
  );
  const boxes = idsIn(shown, BOX);
  expect(idsIn(shown, BUTTON)).toEqual(boxes);
  expect(new Set(boxes).size).toBe(2);
});

test("with an icon the label becomes its name", () => {
  const named = renderHtml(<Popover label="Apps" icon="grip" />);
  expect(named).toContain(`class="degoog-icon-btn"`);
  expect(named).toContain(`title="Apps" aria-label="Apps"`);
  expect(named).toContain(`<i class="fa-solid fa-grip"></i></button>`);
  expect(renderHtml(<Popover label="Apps" icon={<svg />} />)).toContain(
    "<svg></svg></button>",
  );
});

test("Grid takes the smallest width a column may have", () => {
  expect(
    renderHtml(
      <Grid columns={3} min="15rem">
        a
      </Grid>,
    ),
  ).toBe(
    `<div class="degoog-columns" style="--columns: 3; --column-min: 15rem">a</div>`,
  );
});
