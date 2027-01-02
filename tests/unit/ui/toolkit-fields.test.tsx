import { describe, expect, test } from "bun:test";
import { Checkbox } from "../../../src/shared/ui/components/primitives/checkbox";
import { Input } from "../../../src/shared/ui/components/primitives/input";
import { Select } from "../../../src/shared/ui/components/primitives/select";
import { Switch } from "../../../src/shared/ui/components/primitives/switch";
import { Textarea } from "../../../src/shared/ui/components/primitives/textarea";
import { renderHtml } from "../../../src/shared/ui/tribute/html";

const LABEL = '<span class="degoog-field-label">City</span>';
const ERROR =
  '<small class="degoog-field-error" aria-live="polite">No such city</small>';

describe("a field with words around it", () => {
  test("the label is around the field, so no id is needed", () => {
    expect(
      renderHtml(<Input name="city" label="City" hint="Yours" value="Rome" />),
    ).toBe(
      `<label class="degoog-field">${LABEL}<small>Yours</small><input class="degoog-input" name="city" value="Rome"></label>`,
    );
  });

  test("an error comes after the field, and the field says it's wrong", () => {
    expect(
      renderHtml(<Input name="city" label="City" error="No such city" />),
    ).toBe(
      `<label class="degoog-field">${LABEL}<input class="degoog-input" name="city" aria-invalid="true">${ERROR}</label>`,
    );
  });

  test("an error that isn't there yet keeps its place", () => {
    expect(renderHtml(<Input name="city" error={undefined} />)).toBe(
      '<label class="degoog-field"><input class="degoog-input" name="city"></label>',
    );
  });

  test("words are escaped", () => {
    const html = renderHtml(
      <Input label="<b>" hint='"<i>"' error="<u>" value='"><script>' />,
    );
    expect(html).not.toMatch(/<[biu]>|<script/);
  });

  test("an icon sits in the field and isn't read out", () => {
    expect(
      renderHtml(<Input aria-label="Find" icon="magnifying-glass" />),
    ).toBe(
      '<span class="settings-filter"><i class="fa-solid fa-magnifying-glass" aria-hidden="true"></i><input class="degoog-input" aria-label="Find"></span>',
    );
  });

  test("a number keeps its unit", () => {
    const html = renderHtml(
      <Input type="number" name="days" label="City" unit="days" value={3} />,
    );
    expect(html).toStartWith(
      `<label class="degoog-field">${LABEL}<span class="settings-num">`,
    );
    expect(html).toContain(
      '<span class="settings-unit">days</span></span></label>',
    );
    expect(html).toContain('value="3"');
  });
});

describe("value", () => {
  test("chooses the option, by its value or its text, over the one marked by hand", () => {
    expect(
      renderHtml(
        <Select name="unit" value="f">
          <option value="c" selected>
            Celsius
          </option>
          <optgroup label="Old">
            <option>f</option>
          </optgroup>
        </Select>,
      ),
    ).toBe(
      '<span class="degoog-select-wrap settings-select-wrap"><select class="degoog-input" name="unit">' +
        '<option value="c">Celsius</option><optgroup label="Old"><option selected>f</option></optgroup></select></span>',
    );
  });

  test("leaves the options alone when there is none", () => {
    expect(
      renderHtml(
        <Select>
          <option selected>a</option>
        </Select>,
      ),
    ).toContain("<option selected>a</option>");
  });

  test("is the text of a textarea, and can't close it", () => {
    expect(renderHtml(<Textarea name="note" value="a</textarea><b>" />)).toBe(
      '<textarea class="degoog-input settings-textarea" name="note">a&lt;/textarea&gt;&lt;b&gt;</textarea>',
    );
    expect(renderHtml(<Textarea value="" />)).toBe(
      '<textarea class="degoog-input settings-textarea"></textarea>',
    );
  });

  test("keeps the empty line it starts with, which HTML would drop", () => {
    expect(renderHtml(<Textarea value={"\na"} />)).toEndWith(
      ">\n\na</textarea>",
    );
    expect(renderHtml(<Textarea value={"a\n"} />)).toEndWith(">a\n</textarea>");
  });
});

describe("Switch and Checkbox", () => {
  test.each([
    ["Switch", Switch],
    ["Checkbox", Checkbox],
  ])("%s has its words next to it", (_name, Control) => {
    const html = renderHtml(
      <Control
        name="wind"
        label="City"
        hint="Yours"
        error="No such city"
        checked={true}
      />,
    );
    expect(html).toContain(
      '<input type="checkbox" name="wind" checked aria-invalid="true">',
    );
    expect(html).toEndWith(
      `<span class="degoog-field-text">${LABEL}<small>Yours</small>${ERROR}</span></label>`,
    );
  });
});
