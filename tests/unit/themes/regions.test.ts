import { describe, expect, test } from "bun:test";
import { DEFAULT_PHONE_QUERY, parseThemeRegions } from "../../../src/shared/theme-regions";

describe("parseThemeRegions", () => {
  test("accepts a selector or an object for each place", () => {
    expect(
      parseThemeRegions({
        sidebar: { desktop: ".column", phone: { into: "#results-layout", first: true } },
      }),
    ).toEqual({
      phoneQuery: DEFAULT_PHONE_QUERY,
      places: {
        sidebar: {
          desktop: { into: ".column" },
          phone: { into: "#results-layout", first: true },
        },
      },
    });
  });

  test("is off when the theme says nothing usable", () => {
    expect(parseThemeRegions(undefined)).toBeNull();
    expect(parseThemeRegions({ sidebar: { desktop: 4 }, footer: { desktop: ".x" } })).toBeNull();
  });

  test("a theme can change only what counts as a phone", () => {
    expect(parseThemeRegions({ phoneQuery: "(max-width: 900px)" })).toEqual({
      phoneQuery: "(max-width: 900px)",
      places: {},
    });
  });
});
