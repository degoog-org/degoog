import { describe, expect, test } from "bun:test";
import { withoutScripts } from "../../../src/server/extensions/toolkit/without-scripts";
import { Button } from "../../../src/shared/ui/components/primitives/button";
import { renderHtml } from "../../../src/shared/ui/tribute/html";

describe("Button copy", () => {
  test("carries the escaped text", () => {
    expect(renderHtml(<Button copy={'"><b>'}>Copy</Button>)).toContain(
      'data-degoog-copy="&quot;&gt;&lt;b&gt;"',
    );
  });

  test("takes a number, zero too", () => {
    expect(renderHtml(<Button copy={0}>Copy</Button>)).toContain(
      'data-degoog-copy="0"',
    );
  });

  test("is left out where no script can copy", async () => {
    expect(
      await withoutScripts(
        renderHtml(
          <p>
            a<Button copy="a">Copy</Button>
          </p>,
        ),
      ),
    ).toBe("<p>a</p>");
  });
});

describe("Button busy", () => {
  test("shows the spinner and can't be pressed", () => {
    expect(renderHtml(<Button busy>Save</Button>)).toBe(
      '<button class="btn btn--secondary degoog-btn degoog-btn--secondary" type="button" aria-busy="true" disabled><span class="store-spinner" aria-hidden="true"></span>Save</button>',
    );
  });

  test("changes nothing while it's not", () => {
    expect(renderHtml(<Button busy={false}>Save</Button>)).toBe(
      renderHtml(<Button>Save</Button>),
    );
  });
});
