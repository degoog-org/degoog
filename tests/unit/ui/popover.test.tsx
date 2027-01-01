import { expect, test } from "bun:test";
import { Grid } from "../../../src/shared/ui/components/layout/grid";
import { Popover } from "../../../src/shared/ui/components/overlay/popover";
import { renderHtml } from "../../../src/shared/ui/tribute/html";

const ctx = { routeUrl: (path: string): string => `/api/plugin/~apps/${path}` };

test("the button opens the box that belongs to it, without a script", () => {
  const shown = renderHtml(Popover({ label: "My apps", children: "a" }, ctx));
  expect(shown).toContain(`popovertarget="/api/plugin/~apps/My-apps">My apps</button>`);
  expect(shown).toContain(`<div class="degoog-dropdown degoog-popover" id="/api/plugin/~apps/My-apps" popover="auto">a</div>`);
});

test("with an icon the label becomes its name", () => {
  const named = renderHtml(Popover({ label: "Apps", icon: "grip", id: "mine" }, ctx));
  expect(named).toContain(`class="degoog-icon-btn"`);
  expect(named).toContain(`title="Apps" aria-label="Apps" popovertarget="mine"><i class="fa-solid fa-grip"></i></button>`);
  expect(renderHtml(Popover({ label: "Apps", icon: <svg /> }, ctx))).toContain("<svg></svg></button>");
});

test("Grid takes the smallest width a column may have", () => {
  expect(renderHtml(<Grid columns={3} min="15rem">a</Grid>)).toBe(
    `<div class="degoog-columns" style="--columns: 3; --column-min: 15rem">a</div>`,
  );
});
