import { afterAll, beforeEach, describe, expect, spyOn, test } from "bun:test";
import { privatePictures } from "../../src/server/extensions/toolkit/pictures";
import proxyRoutes from "../../src/server/routes/proxy";
import { logger } from "../../src/server/utils/logger";
import * as baseUrl from "../../src/server/utils/net/base-url";
import { buildSignedProxyUrl } from "../../src/server/utils/net/proxy-sign";
import { initServerKey } from "../../src/server/utils/security/server-key";

await initServerKey();

const FAR = "https://far.example/a.png";
const signed = (url = FAR): string => buildSignedProxyUrl(url);
const inHtml = (url = FAR): string => signed(url).replaceAll("&", "&amp;");
const shown = (html: string): string => privatePictures(html, "news");

const warn = spyOn(logger, "warn").mockImplementation(() => {});
const told = (): string => warn.mock.calls.flat().join("\n");

beforeEach(() => warn.mockClear());
afterAll(() => warn.mockRestore());

describe("a picture from another site is signed", () => {
  test.each([
    ["src", `<img alt="a" src="${FAR}">`, `<img alt="a" src="${inHtml()}">`],
    ["no quotes", `<img src=${FAR}>`, `<img src="${inHtml()}">`],
    [
      "a player's picture",
      `<video poster="${FAR}"></video>`,
      `<video poster="${inHtml()}"></video>`,
    ],
    [
      "a picture button",
      `<input type="image" src="${FAR}">`,
      `<input type="image" src="${inHtml()}">`,
    ],
    [
      "svg",
      `<svg><image href="${FAR}"/></svg>`,
      `<svg><image href="${inHtml()}" /></svg>`,
    ],
    [
      "an old background",
      `<td background="${FAR}"></td>`,
      `<td background="${inHtml()}"></td>`,
    ],
    [
      "without scripts",
      `<noscript><img src="${FAR}"></noscript>`,
      `<noscript><img src="${inHtml()}"></noscript>`,
    ],
    [
      "srcset",
      `<img srcset="${FAR}, /b.png 2x">`,
      `<img srcset="${inHtml()}, /b.png 2x">`,
    ],
    [
      "source",
      `<source srcset="/b.png 1x,${FAR} 2x">`,
      `<source srcset="/b.png 1x,${inHtml()} 2x">`,
    ],
    [
      "a comma in srcset",
      `<img srcset="${FAR}?a,b 1x">`,
      `<img srcset="${inHtml(`${FAR}?a,b`)} 1x">`,
    ],
    [
      "style",
      `<p style="color:red;background:url(${FAR}) 0 0">`,
      `<p style="color:red;background:url(&quot;${inHtml()}&quot;) 0 0">`,
    ],
    [
      "quotes in a style",
      `<p style="background:url('${FAR}')">`,
      `<p style="background:url(&quot;${inHtml()}&quot;)">`,
    ],
    [
      "image-set",
      `<p style="background:image-set('${FAR}' 1x)">`,
      `<p style="background:image-set(&quot;${inHtml()}&quot; 1x)">`,
    ],
    [
      "a style that never ends",
      `<p style="background:url(${FAR}">`,
      `<p style="background:url(&quot;${inHtml()}&quot;)">`,
    ],
    [
      "next to an escape",
      `<style>.a\\:b{background:url(${FAR})}</style>`,
      `<style>.a\\:b{background:url("${signed()}")}</style>`,
    ],
    [
      "a style tag",
      `<style>p{background:url(${FAR})}</style>`,
      `<style>p{background:url("${signed()}")}</style>`,
    ],
  ])("%s", (_name, html, expected) => {
    expect(shown(html)).toBe(expected);
  });

  test.each([
    ["entities", `<img src="https&#58;&sol;/far.example/a.png">`],
    ["no protocol", `<img src="//far.example/a.png">`],
    ["backslashes", `<img src="\\\\far.example/a.png">`],
    ["a line break", `<img src=" ht\ntps://far.example/a.png">`],
    ["one slash", `<img src="https:/far.example/a.png">`],
    ["capitals", `<IMG SRC="HTTPS://FAR.example/a.png">`],
    [
      "css escapes",
      `<p style="background:u\\72l(https:\\2f/far.example/a.png)">`,
    ],
    ["the last of a cut text", `<p>so <img src="https://far.example/a.png`],
  ])("however it is written: %s", (_name, html) => {
    const out = shown(html);
    expect(out.replaceAll(inHtml(), "")).not.toContain("far.example");
    expect(out.replaceAll(inHtml(), "")).not.toContain("FAR");
  });
});

test("what is on degoog, already signed or no picture stays as it is", () => {
  for (const html of [
    `<img src="/a.png"><img src="a.png"><img src='data:image/png;base64,AA//,A'>`,
    `<img src="${inHtml()}"><img src='${signed()}'>`,
    `<p style="background:url(#a);font-family:'Inter'">&#123;{ t:a }}</p>`,
    `<style>a[href^="${FAR}"]::after{content: "${FAR}"}</style>`,
    `<a href="${FAR}">${FAR}</a><textarea><img src="${FAR}"></textarea>`,
    `1 < 2 and no tags, ${FAR}`,
  ]) {
    expect(shown(html)).toBe(html);
  }
  expect(shown(shown(`<img src="${FAR}">`))).toBe(shown(`<img src="${FAR}">`));
});

test("degoog's own address stays as it is", () => {
  const base = spyOn(baseUrl, "getBaseUrl").mockReturnValue(
    "https://search.example/degoog",
  );
  try {
    const own = `<img src="https://search.example/degoog/a.png">`;
    expect(shown(own)).toBe(own);
    expect(
      shown(`<img src="https://search.example.far.example/a.png">`),
    ).toContain("/api/proxy/image");
  } finally {
    base.mockRestore();
  }
});

test("a placeholder in a changed style stays text", () => {
  expect(
    shown(`<p style="--a:'&#123;{t:x}}';background:url(${FAR})">`),
  ).not.toContain("{{");
});

test("what isn't a picture stays, and the log says so once, without the address", () => {
  const html = `<video src="${FAR}"></video><iframe src="${FAR}"></iframe><video src="/own.mp4"></video>`;
  expect(shown(html)).toBe(html);
  shown(html);
  expect(warn).toHaveBeenCalledTimes(2);
  expect(told()).toContain("news: <video>");
  expect(told()).toContain("news: <iframe>");
  expect(told()).not.toContain("far.example");
});

test("signing it on its own opens no way into the local network", async () => {
  for (const url of [
    "http://192.168.1.5/a.png",
    "http://127.0.0.1:1/a.png",
    "http://localhost:1/a.png",
    "http://[::1]/a.png",
  ]) {
    const address = shown(`<img src="${url}">`)
      .match(/src="([^"]+)"/)![1]
      .replaceAll("&amp;", "&");
    const response = await proxyRoutes.request(address);
    expect([response.status, await response.text()]).toEqual([
      502,
      "Blocked redirect",
    ]);
  }
});

test("a long list of nothing doesn't hold up the page", () => {
  const started = performance.now();
  shown(
    `<img srcset="${",".repeat(200_000)}"><p style="${"url(".repeat(50_000)}">${"<a ".repeat(50_000)}`,
  );
  expect(performance.now() - started).toBeLessThan(1000);
});
