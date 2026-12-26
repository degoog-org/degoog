import { describe, expect, test } from "bun:test";
import { secretPattern } from "../../../src/server/utils/security/secret-pattern";

const SECRET = "Zq/7 x+é&9=\"Lm";

const mask = (text: string, ...secrets: string[]): string => {
  const known = secretPattern(secrets);
  return known ? text.replace(known, "***") : text;
};

describe("finding a known secret in a text", () => {
  const written: Record<string, string> = {
    "as it is": SECRET,
    "encoded for a url": encodeURIComponent(SECRET),
    "encoded in lowercase": encodeURIComponent(SECRET).replace(/%../g, (code) => code.toLowerCase()),
    "in a json text": JSON.stringify(SECRET).slice(1, -1),
    "as a form field": new URLSearchParams({ v: SECRET }).toString().slice(2),
    "in a parsed url": new URL(`http://127.0.0.1/?v=${SECRET.replace("&", "%26")}`).search.slice(3),
  };

  for (const [how, text] of Object.entries(written)) {
    test(how, () => {
      expect(mask(`before ${text} after`, SECRET)).toBe("before *** after");
    });
  }

  test("a pin sized one wherever it stands as a whole word", () => {
    expect(mask("invalid API key abc123, (abc123) ?pin=abc123. xabc123 abc1234", "abc123")).toBe(
      "invalid API key ***, (***) ?pin=***. xabc123 abc1234",
    );
  });

  test("a tiny one only where a whole value stands", () => {
    expect(mask('a cat at http://127.0.0.1/a/?q=a&x=cat "a" after a while', "a")).toBe(
      'a cat at http://127.0.0.1/***/?q=***&x=cat "***" after a while',
    );
  });

  test("the longest one wins when they overlap", () => {
    expect(mask("?key=abcdefgh-ijkl", "abcdefgh", "abcdefgh-ijkl")).toBe("?key=***");
  });

  test("the letters of the secret itself keep their case", () => {
    expect(mask("?key=ABCDEFGH%2f1", "abcdefgh/1")).toBe("?key=ABCDEFGH%2f1");
  });

  test("a backslash the way an error prints it", () => {
    const secret = "abcd\\efgh\"12";
    expect(mask(Bun.inspect({ key: secret }), secret)).toContain('key: "***"');
  });

  test("empty values hide nothing", () => {
    expect(mask("nothing to hide here", "", "  ", "\n")).toBe("nothing to hide here");
    expect(secretPattern([])).toBeNull();
  });

  test("a text full of near misses stays quick", () => {
    const start = performance.now();
    const text = "abcdefg%25%25".repeat(80_000);
    expect(mask(text, "abcdefgh%", "%%%%%%%%%x")).toBe(text);
    const slashes = "\\".repeat(5_000);
    expect(mask(slashes, `${"\\".repeat(40)}x`)).toBe(slashes);
    expect(performance.now() - start).toBeLessThan(1000);
  });
});
