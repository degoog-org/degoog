import { describe, expect, test } from "bun:test";
import { ago } from "../../../src/shared/utils/ago";

const twoHoursAgo = (): number => Date.now() - 2 * 60 * 60 * 1000;

describe("ago", () => {
  test.each(["*", "en_US", "C", "en-US;q=0.9", ""])(
    "answers instead of throwing for the locale %s",
    (locale) => {
      expect(ago(twoHoursAgo(), locale)).toContain("2");
      expect(ago(Date.now(), locale)).not.toBe("");
      expect(ago("2001-02-03", locale)).not.toBe("");
    },
  );

  test("still speaks the language an underscore locale names", () => {
    expect(ago(twoHoursAgo(), "de_DE")).toBe(ago(twoHoursAgo(), "de-DE"));
  });
});
