import { describe, expect, test } from "bun:test";

const TEMPLATE = new URL(
  "../../src/server/extensions/commands/builtins/help/template.html",
  import.meta.url,
);

const _filterRows = async (rows: string[], typed: string): Promise<string[]> => {
  const html = await Bun.file(TEMPLATE).text();
  const script = html.match(/<script>([\s\S]*?)<\/script>/)?.[1] ?? "";
  const elements = rows.map((helpSearch) => ({
    dataset: { helpSearch },
    style: { display: "" },
    closest: () => null,
  }));
  let onInput = (): void => {};
  const input = {
    value: typed,
    addEventListener: (_: string, handler: () => void) => {
      onInput = handler;
    },
  };
  const page = {
    querySelectorAll: (selector: string) => (selector === ".help-row" ? elements : []),
    querySelector: () => null,
    getElementById: () => input,
  };
  new Function("document", script)(page);
  onInput();
  return elements.filter((el) => el.style.display !== "none").map((el) => el.dataset.helpSearch);
};

const SPEEDTEST = "speedtest Hız Testi İnternet hız testi yapar";
const IP = "ip IP Sorgulama IP adresi bilgilerini sorgular";

describe("help search box", () => {
  test.each([
    ["internet", [SPEEDTEST]],
    ["İNTERNET", [SPEEDTEST]],
    ["HIZ", [SPEEDTEST]],
    ["ip", [IP]],
    ["!", []],
    ["", [SPEEDTEST, IP]],
  ])("typing %p keeps the right commands", async (typed, expected) => {
    expect(await _filterRows([SPEEDTEST, IP], typed)).toEqual(expected);
  });
});
