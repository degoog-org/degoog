import { afterAll, beforeAll, expect, test } from "bun:test";
import { FakeElement, installFakeDom } from "../../helpers/fake-dom";
import { Input } from "../../../src/shared/ui/components/primitives/input";
import { render } from "../../../src/shared/ui/tribute/dom";
import type { VNode } from "../../../src/shared/ui/tribute/types";

let restore: () => void;
beforeAll(() => {
  restore = installFakeDom();
});
afterAll(() => restore());

type Field = FakeElement & { value: string };

const _find = (el: FakeElement, tag: string): Field =>
  (el.children.find((child) => child.tagName === tag) ??
    _find(el.children[0], tag)) as Field;

const drawn = (
  first: VNode,
  tag: string,
): { field: Field; again: (node: VNode) => Field } => {
  const el = new FakeElement("div");
  const into = (node: VNode): Field => {
    render(node, el as unknown as Element);
    return _find(el, tag);
  };
  return { field: into(first), again: into };
};

test("a textarea and a select follow a new value, and keep what somebody did until then", () => {
  for (const tag of ["textarea", "select"]) {
    const node = (value: string, title: string): VNode =>
      tag === "select" ? (
        <select value={value} title={title} />
      ) : (
        <textarea value={value} title={title} />
      );
    const { field, again } = drawn(node("a", "1"), tag);
    expect(field.getAttribute("value")).toBeNull();
    field.value = "typed";
    expect(again(node("a", "2")).value).toBe("typed");
    expect(again(node("b", "2")).value).toBe("b");
  }
});

test("an error and a hint that show up later leave the field where it is", () => {
  const { field, again } = drawn(
    <Input label="City" hint={undefined} error={undefined} />,
    "input",
  );
  expect(again(<Input label="City" hint="Yours" error="No such city" />)).toBe(
    field,
  );
  expect(again(<Input label="City" hint={undefined} error={undefined} />)).toBe(
    field,
  );
});
