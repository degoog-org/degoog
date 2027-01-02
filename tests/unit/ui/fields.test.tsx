import { describe, expect, test } from "bun:test";
import { Input } from "../../../src/shared/ui/components/primitives/input";
import { Select } from "../../../src/shared/ui/components/primitives/select";
import { Textarea } from "../../../src/shared/ui/components/primitives/textarea";
import { renderHtml } from "../../../src/shared/ui/tribute/html";

describe("fields", () => {
  test("the class goes where the caller names the look, and first otherwise", () => {
    expect(renderHtml(<Input id="a" type="text" />)).toBe(
      '<input class="degoog-input" id="a" type="text">',
    );
    expect(
      renderHtml(<Input type="text" id="a" class="mine" value="x" />),
    ).toBe('<input type="text" id="a" class="degoog-input mine" value="x">');
  });

  test("the settings dialog keeps its own class in front", () => {
    expect(renderHtml(<Input variant="dialog" id="a" />)).toBe(
      '<input class="ext-field-input degoog-input" id="a">',
    );
    expect(
      renderHtml(<Input variant="dialog" class="mine" type="number" />),
    ).toBe('<input class="ext-field-input mine degoog-input" type="number">');
  });

  test("a number comes with its unit", () => {
    expect(
      renderHtml(
        <Input type="number" id="a" min={0} unit="ms" aria-label="Wait" />,
      ),
    ).toBe(
      '<span class="settings-num"><input type="number" inputmode="numeric" id="a" class="degoog-input settings-num-input"' +
        ' min="0" step="1" aria-label="Wait"><span class="settings-unit">ms</span></span>',
    );
  });

  test("mono is a look of the textarea, not an attribute", () => {
    expect(
      renderHtml(
        <Textarea id="a" mono={true}>
          x
        </Textarea>,
      ),
    ).toBe(
      '<textarea id="a" class="degoog-input settings-textarea settings-textarea--mono">x</textarea>',
    );
  });

  test.each([
    [
      "settings",
      '<span class="degoog-select-wrap settings-select-wrap"><select class="degoog-input"></select></span>',
    ],
    [
      "filter",
      '<span class="degoog-select-wrap filter-select"><select class="degoog-select"></select></span>',
    ],
    [
      "block",
      '<div class="degoog-select-wrap"><select class="degoog-input"></select></div>',
    ],
    [
      "dialog",
      '<div class="ext-field-select-wrap degoog-select-wrap"><select class="ext-field-input ext-field-select degoog-input"></select></div>',
    ],
  ] as const)("the %s select brings its own wrapper", (variant, html) => {
    expect(renderHtml(<Select variant={variant} />)).toBe(html);
  });
});
