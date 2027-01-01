import { describe, expect, test } from "bun:test";
import { Icon } from "../../../src/shared/ui/components/primitives/icon";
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
