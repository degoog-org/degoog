import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { Notice } from "../../../src/shared/ui/components/feedback/notice";
import { Image } from "../../../src/shared/ui/components/primitives/image";
import { renderHtml } from "../../../src/shared/ui/tribute/html";

const setPage = (href?: string): void => {
  Object.defineProperty(globalThis, "location", {
    value: href && new URL(href),
    configurable: true,
    writable: true,
  });
};

afterEach(() => setPage());

describe("Image", () => {
  test("keeps its size and has an icon behind it for when it fails", () => {
    const html = renderHtml(
      <Image src="/a.png" alt="A cat" width={120} height={80} class="mine" />,
    );
    expect(html).toStartWith(
      '<span class="degoog-image mine" style="width: 120px; aspect-ratio: 120 / 80"><img src="/a.png" alt="A cat" loading="lazy" onerror="',
    );
    expect(html).toEndWith(
      '<span><i class="fa-solid fa-image" aria-label="A cat"></i></span></span>',
    );
  });

  test("shows your own fallback, and no broken picture, without an address", () => {
    expect(renderHtml(<Image src={null} fallback="TC" />)).toBe(
      '<span class="degoog-image"><span>TC</span></span>',
    );
  });

  test("a size that isn't a number can't add styles", () => {
    const width = "1px; position: fixed" as unknown as number;
    expect(renderHtml(<Image src="/a.png" width={width} />)).not.toContain(
      "style=",
    );
  });

  test("leaves a picture from another site out in the browser, and says so once", () => {
    const warn = spyOn(console, "warn").mockImplementation(() => {});
    setPage("https://search.example/search?q=a");
    const shown = [
      "https://far.example/a.png",
      "//far.example/b.png",
      "/api/proxy/image?url=x",
      "data:image/png;base64,AA",
      "https://search.example/c.png",
    ].map((src) => renderHtml(<Image src={src} />).includes("<img"));
    expect(shown).toEqual([false, false, true, true, true]);
    expect(warn).toHaveBeenCalledTimes(1);
    expect(String(warn.mock.calls[0])).not.toContain("far.example");
    warn.mockRestore();
  });
});

describe("Notice", () => {
  test.each([
    ["info", "circle-info", ""],
    ["warning", "triangle-exclamation", ""],
    ["error", "circle-xmark", ' role="alert"'],
  ] as const)("%s", (variant, icon, role) => {
    expect(renderHtml(<Notice variant={variant}>{"<b>"}</Notice>)).toBe(
      `<div class="degoog-notice degoog-notice--${variant}"${role}><i class="fa-solid fa-${icon}" aria-hidden="true"></i><div>&lt;b&gt;</div></div>`,
    );
  });

  test("is an info without a variant", () => {
    expect(renderHtml(<Notice class="mine">a</Notice>)).toStartWith(
      '<div class="degoog-notice degoog-notice--info mine">',
    );
  });
});
