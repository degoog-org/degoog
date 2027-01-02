import { afterEach, describe, expect, spyOn, test } from "bun:test";
import { jsx } from "../../../src/shared/ui/jsx-runtime";
import { renderHtml } from "../../../src/shared/ui/tribute/html";
import { raw } from "../../../src/shared/ui/tribute/rawdogit";
import type { Child } from "../../../src/shared/ui/tribute/types";

const warn = spyOn(console, "warn").mockImplementation(() => {});

const fromApi = (json: string): string =>
  renderHtml(jsx("p", { children: JSON.parse(json) as Child }));

describe("only nodes core made are printed", () => {
  afterEach(() => warn.mockClear());

  test.each([
    ["raw html", '{"k":"raw","html":"<img src=x onerror=alert(1)>"}'],
    [
      "an element",
      '{"k":"el","tag":"img","props":{"src":"x","onerror":"alert(1)"},"children":[]}',
    ],
    [
      "a script",
      '{"k":"el","tag":"script","props":{"src":"https://evil.example/a.js"},"children":[]}',
    ],
    [
      "a fragment",
      '{"k":"frag","children":[{"k":"el","tag":"iframe","props":{"srcdoc":"hi"},"children":[]}]}',
    ],
  ])(
    "%s that came in as JSON is left out, and the console says so",
    (_name, json) => {
      expect(fromApi(json)).toBe("<p></p>");
      expect(warn).toHaveBeenCalledTimes(1);
    },
  );

  test("text, tags, components and raw() still print", () => {
    const Name = ({ who }: { who: string }): JSX.Element => <b>{who}</b>;
    expect(
      renderHtml(
        <p>
          a {1} <Name who="<x>" /> {raw("<i>r</i>")}
        </p>,
      ),
    ).toBe("<p>a 1 <b>&lt;x&gt;</b> <i>r</i></p>");
    expect(warn).not.toHaveBeenCalled();
  });
});
