import { describe, expect, test } from "bun:test";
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
  const CONTROL = '<input type="checkbox" id="x" checked><span class="toggle-slider degoog-toggle"></span>';

  test("is a label around the checkbox, with the caller's attributes in order", () => {
    expect(renderHtml(<Switch class="a" id="b" data-id="c" checked={false} />)).toBe(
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
    expect(renderHtml(<Checkbox class="a" checked={true}>All</Checkbox>)).toBe(
      `<label class="degoog-checkbox-wrap">${CONTROL}All</label>`,
    );
  });

  test("prints only the box inside a row, because the row is the label", () => {
    expect(renderHtml(<Checkbox variant="row" class="a" checked={true} />)).toBe(CONTROL);
  });
});
