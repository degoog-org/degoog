import { describe, expect, test } from "bun:test";
import { ImgColor, ImgLayout, ImgNsfw, ImgSize, ImgType, parseImageFilter } from "../../../src/shared/image-filter";

describe("parseImageFilter", () => {
  test("keeps every known value", () => {
    expect(parseImageFilter("red", "large", "photo", "wide", "on")).toEqual({
      color: ImgColor.RED,
      size: ImgSize.LARGE,
      type: ImgType.PHOTO,
      layout: ImgLayout.WIDE,
      nsfw: ImgNsfw.ON,
    });
  });

  test("drops values outside their enum and keeps the rest", () => {
    expect(parseImageFilter("anything", "large", "<script>", null, "maybe")).toEqual({ size: ImgSize.LARGE });
  });

  test("any and empty values leave no filter at all", () => {
    expect(parseImageFilter("any", "any", "", undefined, null)).toBeUndefined();
  });
});
