import { describe, expect, test } from "bun:test";
import { SettingRow } from "../../../src/client/settings/shared/rows/setting-row";
import { renderHtml } from "../../../src/shared/ui/tribute/html";

describe("SettingRow", () => {
  test("a control sits beside its text, and its label points at it", () => {
    expect(
      renderHtml(
        <SettingRow label="Theme" forId="a" dep="b">
          x
        </SettingRow>,
      ),
    ).toBe(
      '<div class="settings-row" data-dep="b"><span class="settings-row-text">' +
        '<label class="settings-row-label" for="a">Theme</label></span><div class="settings-row-control">x</div></div>',
    );
  });

  test("a stacked row without a label has no empty text", () => {
    expect(
      renderHtml(
        <SettingRow variant="stack" class="mine">
          x
        </SettingRow>,
      ),
    ).toBe(
      '<div class="settings-row settings-row--stack mine"><div class="settings-row-full">x</div></div>',
    );
  });

  test("a switch comes after its text and a checkbox before it, both with the id on the control", () => {
    const text =
      '<span class="settings-row-text"><span class="settings-row-label">L</span></span>';
    const switchRow = renderHtml(
      <SettingRow variant="switch" id="a" label="L" main={true} />,
    );
    const checkRow = renderHtml(
      <SettingRow variant="check" id="a" label="L" />,
    );
    expect(switchRow).toStartWith(
      `<label class="settings-row settings-row--switch settings-row--main">${text}`,
    );
    expect(checkRow).toStartWith(
      '<label class="settings-row settings-row--check degoog-checkbox-wrap"><input',
    );
    expect(checkRow).toEndWith(`${text}</label>`);
    for (const html of [switchRow, checkRow])
      expect(html.split('id="a"')).toHaveLength(2);
  });
});
