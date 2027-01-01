import { describe, expect, mock, test } from "bun:test";
import { Tabs } from "../../../src/shared/ui/components/navigation/tabs";
import type { ElementNode } from "../../../src/shared/ui/tribute/types";

const TABS = [
  { value: "all", label: "All", count: 3 },
  { value: "none", label: "None", count: 0 },
  { value: "web", label: "Web", count: 2 },
];

const _buttons = (value: string, onSelect = mock()) => {
  const list = Tabs({
    label: "Kinds",
    tabs: TABS,
    value,
    onSelect,
  }) as unknown as ElementNode;
  return list.children as ElementNode[];
};

const _press = (button: ElementNode, key: string): void =>
  (button.props.onKeyDown as unknown as (event: object) => void)({ key });

describe("Tabs", () => {
  test("only the active tab is in the tab order, and an empty one can't be picked", () => {
    const buttons = _buttons("all");
    expect(buttons.map(({ props }) => props.tabindex)).toEqual([
      "0",
      "-1",
      "-1",
    ]);
    expect(buttons.map(({ props }) => props.disabled)).toEqual([
      false,
      true,
      false,
    ]);
  });

  test("the arrow keys skip empty tabs and wrap around", () => {
    const onSelect = mock();
    _press(_buttons("all", onSelect)[0], "ArrowRight");
    _press(_buttons("web", onSelect)[2], "ArrowRight");
    _press(_buttons("all", onSelect)[0], "Enter");
    expect(onSelect.mock.calls).toEqual([
      ["web", true],
      ["all", true],
    ]);
  });

  test("the arrow keys switch the views of the Store, an empty one too", () => {
    const onSelect = mock();
    const views = Tabs({
      variant: "views",
      label: "Views",
      tabs: TABS,
      value: "all",
      onSelect,
    }) as unknown as ElementNode;
    const buttons = views.children as ElementNode[];
    expect(buttons.map(({ props }) => props.tabindex)).toEqual([
      "0",
      "-1",
      "-1",
    ]);
    expect(buttons.map(({ props }) => props.disabled)).toEqual([
      undefined,
      undefined,
      undefined,
    ]);
    _press(buttons[0], "ArrowRight");
    _press(buttons[0], "ArrowLeft");
    expect(onSelect.mock.calls).toEqual([
      ["none", true],
      ["web", true],
    ]);
  });
});
