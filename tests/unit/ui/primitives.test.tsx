import { describe, expect, test } from "bun:test";
import { Button } from "../../../src/shared/ui/components/primitives/button";
import { Checkbox } from "../../../src/shared/ui/components/primitives/checkbox";
import { Icon } from "../../../src/shared/ui/components/primitives/icon";
import { Switch } from "../../../src/shared/ui/components/primitives/switch";
import { renderHtml } from "../../../src/shared/ui/tribute/html";

describe("Icon", () => {
  test("prints the class and nothing else by default", () => {
    expect(renderHtml(<Icon name="fa-solid fa-check" />)).toBe(
      '<i class="fa-solid fa-check"></i>',
    );
  });

  test("takes a label for screen readers", () => {
    expect(renderHtml(<Icon name="fa-solid fa-check" label="Done" />)).toBe(
      '<i class="fa-solid fa-check" aria-label="Done"></i>',
    );
  });

  test("hides from screen readers when it only decorates", () => {
    expect(renderHtml(<Icon name="fa-solid fa-check" hidden={true} />)).toBe(
      '<i class="fa-solid fa-check" aria-hidden="true"></i>',
    );
  });
});

describe("Switch", () => {
  const CONTROL =
    '<input type="checkbox" id="x" checked><span class="toggle-slider degoog-toggle"></span>';

  test("is a label around the checkbox, with the caller's attributes in order", () => {
    expect(
      renderHtml(<Switch class="a" id="b" data-id="c" checked={false} />),
    ).toBe(
      '<label class="engine-toggle degoog-toggle-wrap degoog-toggle-wrap--transparent">' +
        '<input type="checkbox" class="a" id="b" data-id="c"><span class="toggle-slider degoog-toggle"></span></label>',
    );
  });

  test("is no label inside a row or a field, because those are one already", () => {
    expect(renderHtml(<Switch variant="row" id="x" checked={true} />)).toBe(
      `<span class="degoog-toggle-wrap">${CONTROL}</span>`,
    );
    expect(renderHtml(<Switch variant="field" id="x" checked={true} />)).toBe(
      `<div class="engine-toggle degoog-toggle-wrap degoog-toggle-wrap--transparent">${CONTROL}</div>`,
    );
  });
});

describe("Checkbox", () => {
  const CONTROL =
    '<input type="checkbox" class="a" checked><span class="degoog-checkbox"><i class="fa-solid fa-check"></i></span>';

  test("is a label around the box and whatever the caller puts next to it", () => {
    expect(
      renderHtml(
        <Checkbox class="a" checked={true}>
          All
        </Checkbox>,
      ),
    ).toBe(`<label class="degoog-checkbox-wrap">${CONTROL}All</label>`);
  });

  test("prints only the box inside a row, because the row is the label", () => {
    expect(
      renderHtml(<Checkbox variant="row" class="a" checked={true} />),
    ).toBe(CONTROL);
  });
});

describe("Button", () => {
  test("prints class and type first when the caller says nothing about order", () => {
    expect(renderHtml(<Button id="x">Go</Button>)).toBe(
      '<button class="btn btn--secondary degoog-btn degoog-btn--secondary" type="button" id="x">Go</button>',
    );
  });

  test("keeps the caller's order when type comes before variant", () => {
    expect(
      renderHtml(<Button type="button" id="x" variant="icon" class="mine" />),
    ).toBe(
      '<button type="button" id="x" class="degoog-icon-btn mine"></button>',
    );
  });

  test("is a button even when type is there but undefined", () => {
    expect(renderHtml(<Button variant="link" type={undefined} />)).toBe(
      '<button class="degoog-link-btn" type="button"></button>',
    );
  });

  test("is a link when it has somewhere to go", () => {
    expect(
      renderHtml(
        <Button variant="primary" href="/x">
          Go
        </Button>,
      ),
    ).toBe(
      '<a class="btn btn--primary degoog-btn degoog-btn--primary" href="/x">Go</a>',
    );
  });
});
